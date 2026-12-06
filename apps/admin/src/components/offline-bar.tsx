import { useCallback, useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { api } from "@workspace/shared";
import { announceDataChanged } from "../lib/hooks";
import { discardBill, offlineCapable, retryRejected, sendQueuedBills, setOnline, useOnline, useQueuedBills } from "../lib/offline";
import { useSession } from "../lib/session";

const RETRY_MS = 15_000;

/**
 * Desktop app only. Says when the server can't be reached, and sends the bills saved on this computer
 * one by one as soon as it can, trying again every few seconds until it works.
 */
export function OfflineBar() {
  const { user } = useSession();
  const online = useOnline();
  const queue = useQueuedBills();
  const restaurantId = user?.restaurantId ?? null;
  const mine = queue.filter((b) => b.restaurantId === restaurantId);
  const waiting = mine.filter((b) => !b.error);
  const refused = mine.filter((b) => b.error);
  const [sending, setSending] = useState(false);
  const latest = useRef({ online, waiting: waiting.length });
  latest.current = { online, waiting: waiting.length };

  const check = useCallback(async () => {
    if (!restaurantId) return;
    try {
      // A cheap call that only works with a connection.
      await api("/auth/me");
    } catch {
      setOnline(false);
      return;
    }
    const wasOffline = !latest.current.online;
    setOnline(true);
    if (latest.current.waiting > 0) {
      setSending(true);
      const sent = await sendQueuedBills(restaurantId);
      setSending(false);
      if (sent > 0) toast.success(`${sent} saved ${sent === 1 ? "bill" : "bills"} sent to the server`);
    }
    // Back online: bring the menu and everything else up to date.
    if (wasOffline) announceDataChanged();
  }, [restaurantId]);

  useEffect(() => {
    if (!offlineCapable) return;
    void check();
    const again = () => void check();
    window.addEventListener("online", again);
    const timer = setInterval(() => {
      if (!latest.current.online || latest.current.waiting > 0) void check();
    }, RETRY_MS);
    return () => {
      window.removeEventListener("online", again);
      clearInterval(timer);
    };
  }, [check]);

  if (!offlineCapable || (online && mine.length === 0)) return null;

  return (
    <div className="mb-4 space-y-2" role="status">
      {(!online || waiting.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-turmeric-soft px-3 py-2 text-sm">
          {!online && <WifiOff className="size-4 shrink-0" />}
          <span className="min-w-0 flex-1">
            {!online
              ? `Working offline. Bills are saved on this computer and sent when the internet is back${waiting.length ? ` (${waiting.length} waiting)` : ""}.`
              : `Sending ${waiting.length} saved ${waiting.length === 1 ? "bill" : "bills"}…`}
          </span>
          {online && !sending && (
            <Button size="sm" variant="outline" onClick={() => void check()}>
              Send now
            </Button>
          )}
        </div>
      )}
      {refused.map((b) => (
        <div key={b.ref} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-chili/10 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            Bill {b.number} (₹{(b.order.total / 100).toFixed(2)}) couldn't be sent: {b.error}
          </span>
          <Button size="sm" variant="outline" onClick={() => retryRejected()}>
            Try again
          </Button>
          <Button size="sm" variant="outline" onClick={() => confirm(`Discard bill ${b.number}? It won't be counted in sales.`) && discardBill(b.ref)}>
            Discard
          </Button>
        </div>
      ))}
    </div>
  );
}
