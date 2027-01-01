import { useState } from "react";
import { CalendarDays, CreditCard, Pencil, Plus, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Switch } from "@workspace/ui/components/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { api, money, type Plan } from "@workspace/shared";
import { cleanAmount, toPaise, toRupees, useApi, useUrlAction } from "../../lib/hooks";
import { CardsSkeleton, EmptyState, ErrorNote, FormField, PageHeader, Pill } from "../../components/bits";

interface Draft {
  id?: number;
  name: string;
  price: string;
  durationDays: string;
  maxStaff: string;
  isActive: boolean;
}

export function PlansPage() {
  const { data: plans, error, loading, reload } = useApi<Plan[]>("/platform/plans");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const blank: Draft = { name: "", price: "", durationDays: "30", maxStaff: "10", isActive: true };
  useUrlAction("new", () => setDraft(blank));

  async function save() {
    if (!draft) return;
    setBusy(true);
    const body = {
      name: draft.name,
      price: toPaise(draft.price),
      durationDays: Number(draft.durationDays),
      maxStaff: Number(draft.maxStaff),
      isActive: draft.isActive,
    };
    try {
      if (draft.id) await api(`/platform/plans/${draft.id}`, { method: "PATCH", body });
      else await api("/platform/plans", { method: "POST", body });
      toast.success(draft.id ? "Plan saved" : `Added ${draft.name}`);
      setDraft(null);
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Subscription plans"
        description="What restaurants pay you. Changing a plan's price only affects new periods."
        actions={
          <Button onClick={() => setDraft(blank)}>
            <Plus /> Add plan
          </Button>
        }
      />
      {error && <ErrorNote onRetry={() => void reload()}>{error}</ErrorNote>}
      {!plans && loading && <CardsSkeleton count={3} className="h-56" />}
      {plans?.length === 0 && (
        <EmptyState title="No plans yet" icon={CreditCard} action={<Button onClick={() => setDraft(blank)}>Add plan</Button>}>
          Restaurants need a plan before you can add them.
        </EmptyState>
      )}
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {(plans ?? []).map((p) => (
          <StaggerItem key={p.id} className={cn("glass-card flex flex-col p-6", !p.isActive && "opacity-70")}>
            <div className="flex items-start justify-between">
              <h2 className="text-lg font-semibold">{p.name}</h2>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Edit ${p.name}`}
                onClick={() => setDraft({ id: p.id, name: p.name, price: toRupees(p.price), durationDays: String(p.durationDays), maxStaff: String(p.maxStaff), isActive: p.isActive })}
              >
                <Pencil />
              </Button>
            </div>
            <p className="mt-3 text-3xl font-bold tracking-tight">{money(p.price)}</p>
            <ul className="mt-5 space-y-2.5 border-t pt-5 text-sm">
              <li className="flex items-center gap-3">
                <CalendarDays className="size-4 text-teal" /> {p.durationDays} days
              </li>
              <li className="flex items-center gap-3">
                <UsersRound className="size-4 text-teal" /> Up to {p.maxStaff} staff logins
              </li>
            </ul>
            {!p.isActive && <Pill className="mt-4 bg-mist text-muted-foreground">Not offered to new restaurants</Pill>}
          </StaggerItem>
        ))}
      </Stagger>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit plan" : "Add plan"}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-4">
              <FormField label="Name" htmlFor="pl-name">
                <Input id="pl-name" autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </FormField>
              <div className="grid grid-cols-3 gap-3">
                <FormField label="Price (₹)" htmlFor="pl-price">
                  <Input id="pl-price" inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: cleanAmount(e.target.value) })} />
                </FormField>
                <FormField label="Days" htmlFor="pl-days">
                  <Input id="pl-days" inputMode="numeric" value={draft.durationDays} onChange={(e) => setDraft({ ...draft, durationDays: e.target.value.replace(/\D/g, "") })} />
                </FormField>
                <FormField label="Staff logins" htmlFor="pl-staff">
                  <Input id="pl-staff" inputMode="numeric" value={draft.maxStaff} onChange={(e) => setDraft({ ...draft, maxStaff: e.target.value.replace(/\D/g, "") })} />
                </FormField>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={draft.isActive} onCheckedChange={(v) => setDraft({ ...draft, isActive: v })} /> Offer to new restaurants
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy || !draft?.name.trim() || !draft?.price || !Number(draft?.durationDays) || !Number(draft?.maxStaff)}>
              {draft?.id ? "Save plan" : "Add plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
