import { useState, type ReactNode } from "react";
import { BellOff, BellRing, CircleAlert, LogOut } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { useNow } from "./use-now";
import { enableAlerts, notificationBlocker } from "./alerts";
import type { Workspace } from "./app";

export function ErrorBar({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-center gap-2 bg-danger px-4 py-2.5 text-sm font-medium text-white sm:px-6">
      <CircleAlert className="size-4 shrink-0" /> {children}
    </p>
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
  const [sound, setSound] = useState(false);

  return (
    <header className="glass-navy sticky top-0 z-20 border-b border-white/10 text-white">
      <div className="flex min-h-16 items-center gap-3 px-4 sm:px-6">
        <span className="size-3 shrink-0 rounded-full ring-4 ring-white/10" style={{ background: color }} />
        <div className="min-w-0">
          <h1 className="truncate text-lg leading-tight font-bold sm:text-xl">{title}</h1>
          {count && <p className="tabular truncate text-xs text-white/70">{count}</p>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 text-sm sm:gap-3">
          <span role="status" className="inline-flex items-center gap-2 px-1 text-white/80">
            <span className="relative grid size-2 place-items-center">
              {live && <span className="live-ping absolute inset-0 rounded-full bg-teal-bright/60" />}
              <span className={cn("size-2 rounded-full", live ? "bg-teal-bright" : "animate-pulse bg-danger")} />
            </span>
            <span className="max-sm:sr-only">{live ? "Live" : "Reconnecting…"}</span>
          </span>
          <button
            onClick={async () => setSound(sound ? false : await enableAlerts())}
            title={notificationBlocker() ?? undefined}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 transition-colors sm:min-h-10",
              sound ? "bg-white/10 hover:bg-white/15" : "bg-teal-bright font-semibold text-navy hover:bg-white",
            )}
          >
            {sound ? <BellRing className="size-4" /> : <BellOff className="size-4" />}
            {sound ? "Alerts on" : "Turn on alerts"}
          </button>
          <span className="tabular hidden text-lg font-semibold sm:inline">{new Date(now).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
          <span className="hidden max-w-40 truncate text-white/70 md:inline">{ws.user.name}</span>
          <button onClick={ws.logout} className="grid size-11 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white sm:size-10" aria-label="Sign out" title="Sign out">
            <LogOut className="size-4.5" />
          </button>
        </div>
      </div>
      {switcher && <div className="px-4 pb-3 sm:px-6">{switcher}</div>}
    </header>
  );
}
