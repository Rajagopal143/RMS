/**
 * Working without the internet, in the desktop app.
 *
 * - What the app needs to carry on (who is signed in, the menu, tables and printers) is kept on this computer.
 * - A takeaway bill made while the server can't be reached is saved here, printed, and sent when it can be,
 *   one at a time, oldest first. Each carries its own reference, so a bill whose "sent" reply was lost is never made twice.
 * - Bills sent this way are bill-only: the kitchen isn't told, and they count in sales on the day they were made.
 */
import { useSyncExternalStore } from "react";
import { api, ApiError, type Order, type SessionUser } from "@workspace/shared";
import { desktop } from "./desktop";

/** The offline bill is a desktop feature; the website and phone apps always need the server. */
export const offlineCapable = !!desktop;

const USER_KEY = "rms.cache.user";
const BOOTSTRAP_KEY = "rms.cache.bootstrap";
const QUEUE_KEY = "rms.queue";
const COUNTER_KEY = "rms.queue.counter";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or unavailable: carry on without the copy
  }
}

/** The last good copy of what the app shows, used when the server can't be reached. */
export const cache = {
  user: {
    get: () => read<SessionUser | null>(USER_KEY, null),
    set: (user: SessionUser | null) => write(USER_KEY, user),
  },
  bootstrap: {
    get: <T>() => read<T | null>(BOOTSTRAP_KEY, null),
    set: (data: unknown) => write(BOOTSTRAP_KEY, data),
  },
  /** Signing out forgets whose data this was. Saved bills stay: they're sent after the next sign-in. */
  clear() {
    write(USER_KEY, null);
    write(BOOTSTRAP_KEY, null);
  },
};

export interface BillBody {
  type: "takeaway";
  customerName: string | null;
  customerPhone: string | null;
  discount: number;
  paymentMode: "cash" | "upi" | "card";
  items: { menuItemId: number; qty: number; notes: string | null }[];
}

export interface QueuedBill {
  /** Sent with the bill so the server recognises it if it arrives twice. */
  ref: string;
  restaurantId: number;
  /** The number printed on the receipt, until the server gives the bill its own. */
  number: number;
  madeAt: string;
  body: BillBody;
  /** What was printed, kept so it can be shown or printed again. */
  order: Order;
  /** Why the server refused it, if it did. Such a bill stays here until someone decides. */
  error?: string;
}

let queue: QueuedBill[] = read<QueuedBill[]>(QUEUE_KEY, []);
const listeners = new Set<() => void>();

function setQueue(next: QueuedBill[]) {
  queue = next;
  write(QUEUE_KEY, next);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Bills waiting to be sent, oldest first. */
export const useQueuedBills = () => useSyncExternalStore(subscribe, () => queue);

/** The next receipt number for a bill made offline. */
export function nextOfflineNumber(): number {
  const next = read<number>(COUNTER_KEY, 0) + 1;
  write(COUNTER_KEY, next);
  return next;
}

export function queueBill(bill: Omit<QueuedBill, "ref" | "madeAt">): QueuedBill {
  const saved: QueuedBill = { ...bill, ref: crypto.randomUUID(), madeAt: new Date().toISOString() };
  setQueue([...queue, saved]);
  return saved;
}

export function discardBill(ref: string) {
  setQueue(queue.filter((b) => b.ref !== ref));
}

/** Gives bills the server turned down another go (after fixing whatever it objected to). */
export function retryRejected() {
  setQueue(queue.map(({ error: _error, ...b }) => b));
}

let sending = false;

/** Sends this restaurant's saved bills one by one. Stops at the first sign the server is still out of reach. */
export async function sendQueuedBills(restaurantId: number): Promise<number> {
  if (sending) return 0;
  sending = true;
  let sent = 0;
  try {
    for (const bill of queue.filter((b) => b.restaurantId === restaurantId && !b.error)) {
      try {
        await api("/orders", { method: "POST", body: { ...bill.body, direct: true, clientRef: bill.ref, madeAt: bill.madeAt } });
        setQueue(queue.filter((b) => b.ref !== bill.ref));
        sent++;
      } catch (e) {
        // No connection, or signed out meanwhile: leave everything as it is and try again later.
        if (!(e instanceof ApiError) || e.status === 0 || e.status === 401 || e.status >= 500) break;
        setQueue(queue.map((b) => (b.ref === bill.ref ? { ...b, error: e.message } : b)));
      }
    }
  } finally {
    sending = false;
  }
  return sent;
}

/** True when a failure means "couldn't reach the server" rather than "the server said no". */
export const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0;

// ---- Whether the server can be reached ----

let online = typeof navigator === "undefined" ? true : navigator.onLine;
const onlineListeners = new Set<() => void>();

export function setOnline(next: boolean) {
  if (next === online) return;
  online = next;
  onlineListeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => setOnline(true));
  window.addEventListener("offline", () => setOnline(false));
}

export const useOnline = () =>
  useSyncExternalStore(
    (l) => {
      onlineListeners.add(l);
      return () => onlineListeners.delete(l);
    },
    () => online,
  );
