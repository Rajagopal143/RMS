import { useSyncExternalStore } from "react";

export interface ConfirmRequest {
  title: string;
  description?: string;
  /** Names the action: "Cancel order", not "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}

type Pending = ConfirmRequest & { resolve: (ok: boolean) => void };

let pending: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** Asks before something that can't be undone. Resolves true only if the person confirms. */
export function confirmAction(request: ConfirmRequest): Promise<boolean> {
  pending?.resolve(false);
  return new Promise((resolve) => {
    pending = { ...request, resolve };
    emit();
  });
}

export function answerConfirm(ok: boolean) {
  pending?.resolve(ok);
  pending = null;
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export const useConfirmRequest = () => useSyncExternalStore<ConfirmRequest | null>(subscribe, () => pending);
