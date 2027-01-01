import { useSyncExternalStore } from "react";

/** The notification centre's list: what the live alerts said, kept on this computer for each login. */
export interface Note {
  id: string;
  tone: "info" | "success" | "warning";
  title: string;
  body: string;
  /** App route to open, e.g. "/tables?table=3". */
  to?: string;
  at: number;
  read: boolean;
}

const KEEP = 50;
let owner: number | null = null;
let notes: Note[] = [];
const listeners = new Set<() => void>();
const storageKey = () => `rms.notifications.${owner}`;

function commit(next: Note[]) {
  notes = next;
  try {
    localStorage.setItem(storageKey(), JSON.stringify(next));
  } catch {
    // storage unavailable: the list lasts until reload
  }
  listeners.forEach((fn) => fn());
}

/** Switches the list to this login's own notifications. */
export function openNotifications(userId: number) {
  if (owner === userId) return;
  owner = userId;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey()) ?? "[]");
    notes = Array.isArray(saved) ? (saved as Note[]) : [];
  } catch {
    notes = [];
  }
  listeners.forEach((fn) => fn());
}

export function addNotification(note: Omit<Note, "id" | "at" | "read">) {
  if (owner === null) return;
  commit([{ ...note, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now(), read: false }, ...notes].slice(0, KEEP));
}

export const markAllRead = () => notes.some((n) => !n.read) && commit(notes.map((n) => ({ ...n, read: true })));
export const markRead = (id: string) => commit(notes.map((n) => (n.id === id ? { ...n, read: true } : n)));
export const clearNotifications = () => commit([]);

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export const useNotifications = () => useSyncExternalStore(subscribe, () => notes);
