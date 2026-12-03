import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Switch } from "@workspace/ui/components/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { cn } from "@workspace/ui/lib/utils";
import { api, featureInfo, type FeatureState, type RestaurantSummary } from "@workspace/shared";
import { useApi } from "../../lib/hooks";
import { ErrorNote } from "../../components/bits";

/** The platform owner's controls for one restaurant: switch features, cap their data, or wipe it. */
export function FeaturesDialog({ restaurant, onClose }: { restaurant: RestaurantSummary; onClose: () => void }) {
  const base = `/platform/restaurants/${restaurant.id}/features`;
  const { data, error, setData } = useApi<FeatureState[]>(base);

  async function change(key: string, body: { enabled?: boolean; rowLimit?: number | null }, done: string) {
    try {
      setData(await api<FeatureState[]>(`${base}/${key}`, { method: "PUT", body }));
      toast.success(done);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function reset(key: string, confirm: string) {
    try {
      const res = await api<{ deleted: number; features: FeatureState[] }>(`${base}/${key}/reset`, { method: "POST", body: { confirm } });
      setData(res.features);
      toast.success(`Deleted ${res.deleted} rows`);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{restaurant.name}: features and data</DialogTitle>
          <DialogDescription>
            Switch features on or off and limit how many database rows each may hold. A full feature refuses new records until you raise its
            limit or delete its data.
          </DialogDescription>
        </DialogHeader>
        {error && <ErrorNote>{error}</ErrorNote>}
        {!data && !error && <p className="text-sm text-muted-foreground">Counting rows…</p>}
        <div className="divide-y">
          {data?.map((f) => (
            <FeatureRow key={f.key} feature={f} restaurantName={restaurant.name} onChange={change} onReset={reset} />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FeatureRow({
  feature: f,
  restaurantName,
  onChange,
  onReset,
}: {
  feature: FeatureState;
  restaurantName: string;
  onChange: (key: string, body: { enabled?: boolean; rowLimit?: number | null }, done: string) => Promise<void>;
  onReset: (key: string, confirm: string) => Promise<boolean>;
}) {
  const info = featureInfo(f.key);
  const saved = f.rowLimit === null ? "" : String(f.rowLimit);
  const [limit, setLimit] = useState(saved);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const full = f.rowLimit !== null && f.rows >= f.rowLimit;

  function saveLimit() {
    const rowLimit = limit.trim() === "" ? null : Math.max(0, Math.floor(Number(limit)));
    void onChange(f.key, { rowLimit }, rowLimit === null ? `${info.label}: no limit` : `${info.label}: limit ${rowLimit} rows`);
  }

  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Switch
          checked={f.enabled}
          onCheckedChange={(enabled) => void onChange(f.key, { enabled }, `${info.label} switched ${enabled ? "on" : "off"}`)}
          aria-label={`${info.label} on or off`}
        />
        <div className="min-w-44 flex-1">
          <p className={cn("font-medium", !f.enabled && "text-muted-foreground")}>{info.label}</p>
          <p className="text-xs text-muted-foreground">{info.description}</p>
        </div>
        {f.tables.length > 0 && (
          <>
            <div className="w-44 text-sm">
              <p className={cn("tabular", full && "font-semibold text-chili")}>
                {f.rows.toLocaleString("en-IN")} {f.rowLimit === null ? "rows" : `of ${f.rowLimit.toLocaleString("en-IN")} rows`}
              </p>
              <p className="text-xs text-muted-foreground">{f.tables.map((t) => `${t.rows} ${t.name}`).join(", ")}</p>
            </div>
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                saveLimit();
              }}
            >
              <Input type="number" min="0" placeholder="No limit" className="h-8 w-28" value={limit} onChange={(e) => setLimit(e.target.value)} aria-label={`${info.label} row limit`} />
              <Button size="sm" variant="outline" disabled={limit === saved}>
                Set
              </Button>
            </form>
            <Button size="icon" variant="ghost" className="size-8 text-chili" disabled={f.rows === 0} aria-label={`Delete ${info.label} data`} onClick={() => setConfirming((c) => !c)}>
              <Trash2 className="size-4" />
            </Button>
          </>
        )}
      </div>
      {f.lastResetAt && (
        <p className="mt-1 text-xs text-muted-foreground">
          Last wiped {new Date(f.lastResetAt).toLocaleString("en-IN")} ({f.lastResetRows} rows)
        </p>
      )}
      {confirming && (
        <form
          className="mt-2 rounded-md bg-chili/10 p-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onReset(f.key, typed)) {
              setConfirming(false);
              setTyped("");
            }
          }}
        >
          <p className="font-semibold text-chili">{info.resetNote} This can't be undone.</p>
          <p className="mt-1">
            Type <span className="font-mono">{restaurantName}</span> to confirm.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Input className="h-8 w-64 bg-card" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Restaurant name" />
            <Button size="sm" variant="destructive" disabled={typed.trim() !== restaurantName.trim()}>
              Delete {f.rows} rows
            </Button>
            <Button size="sm" type="button" variant="ghost" onClick={() => setConfirming(false)}>
              Keep the data
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
