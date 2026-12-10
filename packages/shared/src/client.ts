import type { RealtimeEvent, SessionUser } from "./types";

const SERVER_KEY = "rms.server";
const TOKEN_KEY = "rms.token";

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage unavailable; session lasts until reload
  }
}

/** Where the installed desktop app (loaded from a file, so it has no host of its own) connects until told otherwise. */
const DESKTOP_SERVER = String((import.meta as unknown as { env?: { VITE_DESKTOP_SERVER?: string } }).env?.VITE_DESKTOP_SERVER ?? "https://api.rms.makeyourb.com");

/** Host running the API/WS services. Defaults to the host serving this page (LAN tablets). */
export function getServerHost(): string {
  const saved = safeGet(SERVER_KEY);
  if (saved) return saved;
  if (typeof location !== "undefined" && location.protocol === "file:") return DESKTOP_SERVER;
  const host = typeof location !== "undefined" ? location.hostname : "";
  return host || "localhost";
}

export function setServerHost(host: string) {
  safeSet(SERVER_KEY, host.trim() || null);
}

/** Built bundles (served by the production web server) have PROD set; the dev servers don't. */
const IS_PRODUCTION_BUILD = Boolean((import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD);

/** Set when building for a domain whose API has its own address, e.g. https://api.example.com. */
const API_ORIGIN = String((import.meta as unknown as { env?: { VITE_API_ORIGIN?: string } }).env?.VITE_API_ORIGIN ?? "").replace(/\/+$/, "");

/** A bare address on a local network: localhost, an IP, or a .local name. */
function isLocalNetwork(host: string) {
  return host === "localhost" || host.endsWith(".local") || host.includes(":") || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

/**
 * Where the API and live updates are. In order:
 * 1. A full address typed as the server (http://1.2.3.4 or https://app.example.com): used as is.
 * 2. The API address set at build time (VITE_API_ORIGIN), for a production build served from its domain.
 * 3. This page's own address, when it's a production build served by the web server, which
 *    forwards /api and /ws to the services. This is how a server without an API domain works, on an IP.
 * 4. A local-network address (the dev setup): the services on their own ports, 3001 and 3002.
 * 5. Any other name is treated as a domain served over https.
 */
function endpoints(): { api: string; ws: string } {
  const host = getServerHost();
  const typed = host.match(/^(https?):\/\/([^/]+)/i);
  if (typed) {
    const secure = typed[1]!.toLowerCase() === "https";
    return { api: `${typed[1]}://${typed[2]}/api`, ws: `${secure ? "wss" : "ws"}://${typed[2]}/ws` };
  }
  const here = typeof location !== "undefined" && /^https?:$/.test(location.protocol) ? location : null;
  if (IS_PRODUCTION_BUILD && API_ORIGIN && here && host === here.hostname) {
    return { api: `${API_ORIGIN}/api`, ws: `${API_ORIGIN.replace(/^http/i, "ws")}/ws` };
  }
  if (IS_PRODUCTION_BUILD && here && host === here.hostname) {
    return { api: `${here.origin}/api`, ws: `${here.protocol === "https:" ? "wss" : "ws"}://${here.host}/ws` };
  }
  if (isLocalNetwork(host)) return { api: `http://${host}:3001/api`, ws: `ws://${host}:3002` };
  return { api: `https://${host}/api`, ws: `wss://${host}/ws` };
}

export const apiBase = () => endpoints().api;
export const wsUrl = () => endpoints().ws;

/**
 * The Android app signs people in itself, then opens these screens with the sign-in in the address's # part
 * (`#rms-token=…`). It's taken here, before anything else reads it, and removed from the address at once.
 */
function takeAppToken() {
  if (typeof location === "undefined") return;
  const found = location.hash.match(/rms-token=([^&]+)/);
  if (!found) return;
  safeSet(TOKEN_KEY, decodeURIComponent(found[1]!));
  history.replaceState(null, "", location.pathname + location.search);
}
takeAppToken();

let token: string | null = safeGet(TOKEN_KEY);

export function getToken() {
  return token;
}

/** Present only inside the Android app, which listens for people signing out. */
type AppBridge = { postMessage(message: string): void };

export function setToken(next: string | null) {
  token = next;
  safeSet(TOKEN_KEY, next);
  if (next === null && typeof window !== "undefined") (window as unknown as { RMSApp?: AppBridge }).RMSApp?.postMessage("logout");
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method: init.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(`Can't reach the server at ${getServerHost()}. Check that it's running.`, 0);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export async function login(email: string, password: string) {
  const res = await api<{ token: string; user: SessionUser }>("/auth/login", {
    method: "POST",
    body: { email, password },
  });
  setToken(res.token);
  return res.user;
}

/**
 * Subscribes to real-time events for the signed-in user. Reconnects automatically.
 * Returns an unsubscribe function.
 */
export function subscribeRealtime(
  onEvent: (e: RealtimeEvent) => void,
  onStatus?: (connected: boolean) => void,
): () => void {
  let socket: WebSocket | null = null;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    if (!token) return;
    socket = new WebSocket(`${wsUrl()}?token=${encodeURIComponent(token)}`);
    socket.onopen = () => onStatus?.(true);
    socket.onmessage = (msg) => {
      try {
        const data = JSON.parse(String(msg.data));
        if (data?.type && data.type !== "welcome") onEvent(data as RealtimeEvent);
      } catch {
        // ignore malformed frames
      }
    };
    socket.onclose = () => {
      onStatus?.(false);
      if (!closed) retry = setTimeout(connect, 2000);
    };
  };

  connect();
  return () => {
    closed = true;
    clearTimeout(retry);
    socket?.close();
  };
}
