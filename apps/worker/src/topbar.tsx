import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@workspace/ui/components/alert-dialog";
import { api, type AttendanceRecord } from "@workspace/shared";
import { BellOff, BellRing, LogOut } from "lucide-react";
import { alertsWanted, enableAlerts, notificationBlocker, setAlertsWanted, subscribePush, unsubscribePush } from "./alerts";
import type { Workspace } from "./app";

export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Check in and out for today's attendance. Hidden when attendance is switched off for the restaurant. */
function Attendance() {
  // undefined: still loading, or not available.
  const [record, setRecord] = useState<AttendanceRecord | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<AttendanceRecord | null>("/attendance/me")
      .then(setRecord)
      .catch(() => setRecord(undefined));
  }, []);

  if (record === undefined) return null;
  const action = !record?.checkInAt ? "in" : !record.checkOutAt ? "out" : null;
  if (!action) return <span className="text-white/60">Checked out</span>;

  async function check() {
    setBusy(true);
    try {
      setRecord(await api<AttendanceRecord>(`/attendance/check-${action}`, { method: "POST" }));
      toast.success(action === "in" ? "Checked in. Have a good shift." : "Checked out. See you.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const className = `h-10 whitespace-nowrap rounded-md px-3 ${action === "in" ? "bg-basil font-semibold text-white" : "bg-white/10"}`;
  if (action === "in") {
    return (
      <button onClick={check} disabled={busy} className={className}>
        Check in
      </button>
    );
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger disabled={busy} className={className}>
        Check out
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Check out for today?</AlertDialogTitle>
          <AlertDialogDescription>This ends your shift on the attendance register. You can't check in again today.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay checked in</AlertDialogCancel>
          <AlertDialogAction onClick={check}>Check out</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Signing out always asks first, and offers to end the shift if it's still running. */
export function SignOutButton({ ws, className, children }: { ws: Workspace; className?: string; children: ReactNode }) {
  const [onShift, setOnShift] = useState(false);

  async function look(open: boolean) {
    if (!open || ws.user.role === "owner") return;
    const record = await api<AttendanceRecord | null>("/attendance/me").catch(() => null);
    setOnShift(!!record?.checkInAt && !record.checkOutAt);
  }

  // This phone stops getting the person's notifications once they leave.
  const leave = async () => {
    await unsubscribePush();
    ws.logout();
  };

  async function checkOutAndLeave() {
    try {
      await api("/attendance/check-out", { method: "POST" });
      await leave();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <AlertDialog onOpenChange={look}>
      <AlertDialogTrigger className={className} aria-label="Sign out">
        {children}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Sign out?</AlertDialogTitle>
          <AlertDialogDescription>
            {onShift ? "You're still checked in. Signing out doesn't end your shift." : `You'll need your username and password to sign back in, ${ws.user.name}.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay signed in</AlertDialogCancel>
          {onShift && <AlertDialogAction onClick={checkOutAndLeave}>Check out and sign out</AlertDialogAction>}
          <AlertDialogAction variant={onShift ? "outline" : "default"} onClick={leave}>
            Sign out
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Topbar({
  ws,
  title,
  color,
  live,
  count,
  switcher,
}: {
  ws: Workspace;
  title: string;
  color: string;
  live: boolean;
  count: string;
  switcher?: ReactNode;
}) {
  const now = useNow(15_000);
  const [sound, setSound] = useState(alertsWanted);

  useEffect(() => {
    void subscribePush();
  }, []);

  function toggleAlerts() {
    setAlertsWanted(!sound);
    setSound(!sound);
    if (!sound) void enableAlerts();
    else void unsubscribePush();
  }

  return (
    // Stays at the top while the page scrolls, and never wraps: one row, whatever the phone.
    <header className="sticky top-0 z-20 border-b border-white/10 bg-ink pt-[env(safe-area-inset-top)] text-white">
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-4 sm:px-5">
        <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: color }} />
        <h1 className="min-w-0 truncate text-xl font-semibold">{title}</h1>
        <span className="tabular hidden whitespace-nowrap text-sm text-white/60 md:inline">{count}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 text-sm sm:gap-3">
          {/* Just a dot: green while live, pulsing red while reconnecting. */}
          <span className="grid size-6 shrink-0 place-items-center" title={live ? "Live" : "Reconnecting"}>
            <span aria-hidden className={`size-2.5 rounded-full ${live ? "bg-basil" : "animate-pulse bg-chili"}`} />
            <span className="sr-only">{live ? "Live" : "Reconnecting"}</span>
          </span>
          {ws.user.role !== "owner" && <Attendance />}
          <button
            onClick={toggleAlerts}
            // The tap that switches alerts off must not wake them again on its way up.
            onPointerUp={(e) => e.stopPropagation()}
            title={sound ? (notificationBlocker() ?? "Alerts are on") : "Alerts are off"}
            aria-label={sound ? "Alerts on. Tap to turn off" : "Alerts off. Tap to turn on"}
            aria-pressed={sound}
            className={`grid size-10 shrink-0 place-items-center rounded-md ${sound ? "bg-white/10" : "bg-turmeric text-ink"}`}
          >
            {sound ? <BellRing className="size-4" /> : <BellOff className="size-4" />}
          </button>
          <span className="tabular hidden text-lg lg:inline">{new Date(now).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
          <span className="hidden max-w-40 truncate text-white/60 lg:inline">{ws.user.name}</span>
          <SignOutButton ws={ws} className="grid size-10 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white">
            <LogOut className="size-4" />
          </SignOutButton>
        </div>
      </div>
      {switcher && <div className="overflow-x-auto px-3 pb-2 sm:px-5">{switcher}</div>}
    </header>
  );
}
