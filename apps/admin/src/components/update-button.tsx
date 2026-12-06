import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { desktop } from "../lib/desktop";

const RECHECK_MS = 6 * 60 * 60 * 1000;

/** Desktop app only: shows the version, and a button that finds and fetches the newest installer. */
export function UpdateButton({ collapsed }: { collapsed?: boolean }) {
  const [version, setVersion] = useState("");
  const [latest, setLatest] = useState<string | null>(null);
  const [busy, setBusy] = useState<"checking" | "downloading" | null>(null);
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState("");

  const check = useCallback(async (quiet: boolean) => {
    if (!desktop) return;
    setBusy("checking");
    setNote("");
    const r = await desktop.checkForUpdate();
    setBusy(null);
    if (!r.ok) return quiet ? undefined : setNote(r.error);
    setVersion(r.current);
    setLatest(r.available ? r.latest : null);
    if (!quiet && !r.available) setNote("You have the latest version");
  }, []);

  useEffect(() => {
    if (!desktop) return;
    void desktop.version().then(setVersion);
    void check(true);
    const timer = setInterval(() => void check(true), RECHECK_MS);
    const stop = desktop.onUpdateProgress(setProgress);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [check]);

  async function install() {
    if (!desktop) return;
    setBusy("downloading");
    setProgress(0);
    setNote("");
    const r = await desktop.installUpdate();
    setBusy(null);
    setNote(r.ok ? r.done : r.error);
  }

  if (!desktop) return null;
  const downloading = busy === "downloading";
  const label = downloading ? `Downloading ${Math.round(progress * 100)}%` : latest ? `Update to ${latest}` : busy === "checking" ? "Checking…" : "Check for updates";
  const Icon = latest ? Download : RefreshCw;

  return (
    <div className={cn("mb-3", collapsed && "flex justify-center")}>
      {!collapsed && version && <p className="mb-1 text-white/50">Version {version}</p>}
      <button
        onClick={() => (latest ? void install() : void check(false))}
        disabled={busy !== null}
        title={label}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md",
          latest ? "bg-turmeric px-2 py-1 font-semibold text-ink hover:brightness-95" : "text-white/70 hover:text-white",
          busy && "opacity-70",
        )}
      >
        <Icon className={cn("size-3.5", busy === "checking" && "animate-spin")} /> {!collapsed && label}
      </button>
      {!collapsed && note && <p className="mt-1 max-w-48 text-white/60">{note}</p>}
    </div>
  );
}
