import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { api, subscribeRealtime, type RealtimeEvent } from "@workspace/shared";

/** Fetches `path` and exposes reload(); pass null to skip. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);
  // Only the newest request may write, so a slow answer for an old filter can't replace a newer one.
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (path === null) return;
    const request = ++latest.current;
    setLoading(true);
    try {
      const next = await api<T>(path);
      if (request !== latest.current) return;
      setData(next);
      setError(null);
    } catch (e) {
      if (request === latest.current) setError((e as Error).message);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}

// ---- One live connection shared by every screen that listens ----

const eventListeners = new Set<(e: RealtimeEvent) => void>();
const statusListeners = new Set<(connected: boolean) => void>();
let closeConnection: (() => void) | null = null;
let isConnected = false;

function listen(onEvent: (e: RealtimeEvent) => void, onStatus: (connected: boolean) => void) {
  eventListeners.add(onEvent);
  statusListeners.add(onStatus);
  onStatus(isConnected);
  closeConnection ??= subscribeRealtime(
    (e) => eventListeners.forEach((fn) => fn(e)),
    (connected) => {
      isConnected = connected;
      statusListeners.forEach((fn) => fn(connected));
    },
  );
  return () => {
    eventListeners.delete(onEvent);
    statusListeners.delete(onStatus);
    if (eventListeners.size === 0) {
      closeConnection?.();
      closeConnection = null;
      isConnected = false;
    }
  };
}

/** Calls `onEvent` for every realtime event; returns whether the socket is connected. */
export function useRealtime(onEvent?: (e: RealtimeEvent) => void) {
  const handler = useRef(onEvent);
  const [connected, setConnected] = useState(isConnected);
  useEffect(() => {
    handler.current = onEvent;
  });
  useEffect(() => listen((e) => handler.current?.(e), setConnected), []);
  return connected;
}

/** The current time, refreshed so "12 min" labels keep counting. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** useState that survives a reload, for filters and layout choices. `valid` rejects stale stored values. */
export function usePersisted<T>(key: string, initial: T, valid: (value: unknown) => boolean = () => true) {
  const storageKey = `rms.pref.${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) return initial;
      const parsed: unknown = JSON.parse(raw);
      return valid(parsed) ? (parsed as T) : initial;
    } catch {
      return initial;
    }
  });
  const update = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // storage unavailable: the choice lasts until reload
      }
    },
    [storageKey],
  );
  return [value, update] as const;
}

/**
 * Runs `action` when the URL carries `?name=value`, then drops it. This is how search, quick actions
 * and notifications open something on another page.
 */
export function useUrlAction(name: string, action: (value: string) => void) {
  const [params, setParams] = useSearchParams();
  const value = params.get(name);
  const run = useRef(action);
  useEffect(() => {
    run.current = action;
  });
  useEffect(() => {
    if (value === null) return;
    run.current(value);
    setParams(
      (p) => {
        p.delete(name);
        return p;
      },
      { replace: true },
    );
  }, [name, value, setParams]);
}

// ---- Dates, on this computer's clock ----

export function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const todayIso = () => isoDay(new Date());
export function shiftDay(day: string, by: number) {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + by);
  return isoDay(d);
}
export const dayLabel = (day: string, withYear = false) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });

export interface DayRange {
  from: string;
  to: string;
}

export type PresetId = "today" | "yesterday" | "7d" | "30d" | "month" | "lastMonth" | "90d";
export const PRESETS: { id: PresetId; label: string; range: () => DayRange }[] = [
  { id: "today", label: "Today", range: () => ({ from: todayIso(), to: todayIso() }) },
  { id: "yesterday", label: "Yesterday", range: () => ({ from: shiftDay(todayIso(), -1), to: shiftDay(todayIso(), -1) }) },
  { id: "7d", label: "Last 7 days", range: () => ({ from: shiftDay(todayIso(), -6), to: todayIso() }) },
  { id: "30d", label: "Last 30 days", range: () => ({ from: shiftDay(todayIso(), -29), to: todayIso() }) },
  {
    id: "month",
    label: "This month",
    range: () => {
      const d = new Date();
      return { from: isoDay(new Date(d.getFullYear(), d.getMonth(), 1)), to: todayIso() };
    },
  },
  {
    id: "lastMonth",
    label: "Last month",
    range: () => {
      const d = new Date();
      return { from: isoDay(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: isoDay(new Date(d.getFullYear(), d.getMonth(), 0)) };
    },
  },
  { id: "90d", label: "Last 90 days", range: () => ({ from: shiftDay(todayIso(), -89), to: todayIso() }) },
];

/** A saved range: a preset keeps meaning "this month" tomorrow; custom dates stay put. */
export type SavedRange = { preset: PresetId } | DayRange;
export function resolveRange(saved: SavedRange): DayRange {
  if (!("preset" in saved)) return saved;
  return (PRESETS.find((p) => p.id === saved.preset) ?? PRESETS[0]!).range();
}
export function isSavedRange(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<DayRange> & { preset?: unknown };
  if (v.preset !== undefined) return PRESETS.some((p) => p.id === v.preset);
  const day = /^\d{4}-\d{2}-\d{2}$/;
  return day.test(v.from ?? "") && day.test(v.to ?? "") && v.from! <= v.to!;
}

/** Rupees text field value <-> paise. */
export const toPaise = (rupees: string) => Math.round(Number(rupees || 0) * 100);
export const toRupees = (paise: number) => (paise / 100).toFixed(2).replace(/\.00$/, "");
export const cleanAmount = (text: string) => text.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");

export function minutesBetween(iso: string, now: number) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

/** "4 min", "2 h 10 min", "3 d". */
export function ago(iso: string, now: number) {
  const min = minutesBetween(iso, now);
  if (min < 60) return `${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return min % 60 ? `${hours} h ${min % 60} min` : `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** "1 item", "3 items": how many plates, not how many lines. */
export function itemCount(order: { items: { qty: number }[] }) {
  const n = order.items.reduce((sum, i) => sum + i.qty, 0);
  return `${n} ${n === 1 ? "item" : "items"}`;
}
