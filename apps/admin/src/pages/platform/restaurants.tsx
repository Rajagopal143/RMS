import { useState } from "react";
import { Building2, CalendarClock, CircleDollarSign, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { api, money, moneyWhole, type Plan, type RestaurantSummary, type Subscription } from "@workspace/shared";
import { useApi, usePersisted, useUrlAction } from "../../lib/hooks";
import { confirmAction } from "../../lib/confirm";
import { Chip, EmptyState, ErrorNote, FormField, PageHeader, Pill, SearchInput, StatCard, TableSkeleton } from "../../components/bits";

interface Stats {
  restaurants: number;
  active: number;
  expired: number;
  expiringSoon: number;
  revenue: number;
}

const blank = { name: "", phone: "", address: "", gstin: "", planId: "", ownerName: "", ownerEmail: "", ownerPassword: "" };

function daysLeft(sub: Subscription | null) {
  if (!sub) return null;
  return Math.ceil((new Date(sub.endsAt).getTime() - Date.now()) / 86_400_000);
}

const STANDING = {
  active: { label: "Active", cls: "bg-success-soft text-success-ink" },
  ending: { label: "Ending soon", cls: "bg-warning-soft text-warning-ink" },
  expired: { label: "Expired", cls: "bg-danger-soft text-danger-ink" },
  disabled: { label: "Disabled", cls: "bg-mist text-muted-foreground" },
} as const;
type Filter = keyof typeof STANDING | "all";

function standing(r: RestaurantSummary): keyof typeof STANDING {
  if (!r.isActive) return "disabled";
  const left = daysLeft(r.subscription);
  if (r.subscription?.status !== "active" || left === null || left <= 0) return "expired";
  return left <= 7 ? "ending" : "active";
}

export function RestaurantsPage() {
  const { data: list, error, loading, reload } = useApi<RestaurantSummary[]>("/platform/restaurants");
  const { data: plans } = useApi<Plan[]>("/platform/plans");
  const { data: stats, reload: reloadStats } = useApi<Stats>("/platform/stats");
  const [creating, setCreating] = useState<typeof blank | null>(null);
  const [selected, setSelected] = useState<RestaurantSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = usePersisted<Filter>("restaurants.filter", "all", (v) => v === "all" || (typeof v === "string" && v in STANDING));

  const refresh = async () => {
    await Promise.all([reload(), reloadStats()]);
  };

  async function create() {
    if (!creating) return;
    setBusy(true);
    try {
      await api("/platform/restaurants", {
        method: "POST",
        body: {
          name: creating.name,
          phone: creating.phone || null,
          address: creating.address || null,
          gstin: creating.gstin || null,
          planId: Number(planId),
          owner: { name: creating.ownerName, email: creating.ownerEmail, password: creating.ownerPassword },
        },
      });
      toast.success(`${creating.name} is set up. Share the owner login with them.`);
      setCreating(null);
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const activePlans = (plans ?? []).filter((p) => p.isActive);
  const startCreating = () => setCreating({ ...blank, planId: activePlans[0] ? String(activePlans[0].id) : "" });
  useUrlAction("new", startCreating);
  // The form can open from a link before the plans arrive; pick the first one once they do.
  const planId = creating?.planId || (activePlans[0] ? String(activePlans[0].id) : "");

  const q = query.trim().toLowerCase();
  const shown = (list ?? []).filter((r) => (filter === "all" || standing(r) === filter) && (!q || [r.name, r.address, r.phone, r.ownerName, r.ownerEmail].some((t) => t?.toLowerCase().includes(q))));

  return (
    <div>
      <PageHeader
        title="Restaurants"
        description="Every restaurant on your platform, with its owner login and subscription."
        actions={
          <Button onClick={startCreating}>
            <Plus /> Add restaurant
          </Button>
        }
      />
      {stats && (
        <Stagger className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StaggerItem>
            <StatCard tone="navy" label="Subscription revenue" icon={CircleDollarSign} value={stats.revenue} format={moneyWhole} footer="All periods, not counting cancelled" />
          </StaggerItem>
          <StaggerItem>
            <StatCard label="Restaurants" icon={Building2} value={stats.restaurants} footer="On your platform" />
          </StaggerItem>
          <StaggerItem>
            <StatCard label="Active" icon={ShieldCheck} value={stats.active} footer={`${stats.expired} expired`} />
          </StaggerItem>
          <StaggerItem>
            <StatCard tone={stats.expiringSoon ? "warning" : "glass"} label="Ending in 7 days" icon={CalendarClock} value={stats.expiringSoon} footer={stats.expiringSoon ? "Remind them to renew" : "Nobody to chase"} />
          </StaggerItem>
        </Stagger>
      )}
      {error && <ErrorNote onRetry={() => void refresh()}>{error}</ErrorNote>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput className="w-full sm:w-72" placeholder="Search restaurant or owner" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          <Chip on={filter === "all"} onClick={() => setFilter("all")}>All</Chip>
          {(Object.keys(STANDING) as (keyof typeof STANDING)[]).map((id) => (
            <Chip key={id} on={filter === id} onClick={() => setFilter(id)}>{STANDING[id].label}</Chip>
          ))}
        </div>
      </div>
      {!list && loading && <TableSkeleton />}
      {list && shown.length === 0 && (
        list.length === 0 ? (
          <EmptyState title="No restaurants yet" icon={Building2} action={<Button onClick={startCreating}>Add restaurant</Button>}>
            Add your first restaurant to create its owner login.
          </EmptyState>
        ) : (
          <EmptyState title="No restaurants match" icon={Building2} action={<Button variant="outline" onClick={() => { setQuery(""); setFilter("all"); }}>Clear filters</Button>} />
        )
      )}
      {shown.length > 0 && (
        <div className="panel overflow-hidden">
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Restaurant</TableHead>
                <TableHead>Owner login</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Subscription</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => {
                const left = daysLeft(r.subscription);
                const state = standing(r);
                return (
                  <TableRow key={r.id}>
                    <TableCell data-primary>
                      <span>
                        <span className="block font-semibold">{r.name}</span>
                        <span className="block text-xs text-muted-foreground">{r.address}</span>
                      </span>
                    </TableCell>
                    <TableCell data-label="Owner">
                      <span>
                        {r.ownerName}
                        <span className="block text-xs text-muted-foreground">{r.ownerEmail}</span>
                      </span>
                    </TableCell>
                    <TableCell data-label="Plan">{r.subscription?.planName ?? "—"}</TableCell>
                    <TableCell data-label="Subscription">
                      <span className="inline-flex flex-wrap items-center justify-end gap-2">
                        <Pill className={STANDING[state].cls}>{STANDING[state].label}</Pill>
                        {(state === "active" || state === "ending") && (
                          <span className="text-xs text-muted-foreground">
                            {left} {left === 1 ? "day" : "days"} left
                          </span>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" className="max-sm:mt-1 max-sm:w-full" onClick={() => setSelected(r)}>
                        Manage
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!creating} onOpenChange={(o) => !o && setCreating(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add restaurant</DialogTitle>
            <DialogDescription>Creates the restaurant, its owner login and the first subscription period.</DialogDescription>
          </DialogHeader>
          {creating && (
            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Restaurant name" htmlFor="c-name">
                  <Input id="c-name" autoFocus value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} />
                </FormField>
                <FormField label="Phone" htmlFor="c-phone">
                  <Input id="c-phone" value={creating.phone} onChange={(e) => setCreating({ ...creating, phone: e.target.value })} />
                </FormField>
              </div>
              <FormField label="Address" htmlFor="c-addr">
                <Input id="c-addr" value={creating.address} onChange={(e) => setCreating({ ...creating, address: e.target.value })} />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="GSTIN" htmlFor="c-gst">
                  <Input id="c-gst" className="uppercase" value={creating.gstin} onChange={(e) => setCreating({ ...creating, gstin: e.target.value.toUpperCase() })} />
                </FormField>
                <FormField label="Plan" htmlFor="c-plan">
                  <NativeSelect id="c-plan" className="w-full" value={planId} onChange={(e) => setCreating({ ...creating, planId: e.target.value })}>
                    {activePlans.map((p) => (
                      <NativeSelectOption key={p.id} value={p.id}>
                        {p.name} · {money(p.price)} / {p.durationDays} days
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </FormField>
              </div>
              <p className="border-t pt-4 text-sm font-semibold">Owner login</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Owner name" htmlFor="c-oname">
                  <Input id="c-oname" value={creating.ownerName} onChange={(e) => setCreating({ ...creating, ownerName: e.target.value })} />
                </FormField>
                <FormField label="Owner email" htmlFor="c-oemail">
                  <Input id="c-oemail" type="email" value={creating.ownerEmail} onChange={(e) => setCreating({ ...creating, ownerEmail: e.target.value })} />
                </FormField>
              </div>
              <FormField label="Temporary password" htmlFor="c-opass" hint="At least 6 characters. Share it with the owner.">
                <Input id="c-opass" value={creating.ownerPassword} onChange={(e) => setCreating({ ...creating, ownerPassword: e.target.value })} />
              </FormField>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(null)}>
              Cancel
            </Button>
            <Button
              onClick={create}
              disabled={busy || !creating?.name.trim() || !planId || !creating?.ownerEmail || (creating?.ownerPassword.length ?? 0) < 6 || !creating?.ownerName}
            >
              Add restaurant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selected && <ManageDialog restaurant={selected} plans={activePlans} onClose={() => setSelected(null)} onChanged={refresh} />}
    </div>
  );
}

function ManageDialog({
  restaurant,
  plans,
  onClose,
  onChanged,
}: {
  restaurant: RestaurantSummary;
  plans: Plan[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const { data: subs, reload } = useApi<Subscription[]>(`/platform/restaurants/${restaurant.id}/subscriptions`);
  const [planId, setPlanId] = useState(String(restaurant.subscription?.planId ?? plans[0]?.id ?? ""));
  const [password, setPassword] = useState("");
  const [isActive, setIsActive] = useState(restaurant.isActive);

  async function run(action: () => Promise<unknown>, message: string) {
    try {
      await action();
      toast.success(message);
      await Promise.all([reload(), onChanged()]);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const plan = plans.find((p) => String(p.id) === planId);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{restaurant.name}</DialogTitle>
          <DialogDescription>
            Owner: {restaurant.ownerName} ({restaurant.ownerEmail})
          </DialogDescription>
        </DialogHeader>

        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Renew or change plan</h3>
          <div className="flex gap-2">
            <NativeSelect className="w-full" value={planId} onChange={(e) => setPlanId(e.target.value)} aria-label="Plan">
              {plans.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.name} · {money(p.price)} / {p.durationDays} days
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              disabled={!plan}
              onClick={() =>
                run(
                  () => api(`/platform/restaurants/${restaurant.id}/subscriptions`, { method: "POST", body: { planId: Number(planId) } }),
                  `Added ${plan!.durationDays} days of ${plan!.name}`,
                )
              }
            >
              Add period
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">The new period starts when the current one ends, or today if it has already expired.</p>
        </section>

        <section className="scroll-thin max-h-52 overflow-y-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plan</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(subs ?? []).map((s) => (
                <TableRow key={s.id} className={s.status === "cancelled" ? "opacity-50" : ""}>
                  <TableCell>{s.planName}</TableCell>
                  <TableCell className="tabular text-xs">{new Date(s.startsAt).toLocaleDateString("en-IN")}</TableCell>
                  <TableCell className="tabular text-xs">{new Date(s.endsAt).toLocaleDateString("en-IN")}</TableCell>
                  <TableCell className="tabular text-right">{money(s.amount)}</TableCell>
                  <TableCell className="text-right">
                    {s.status === "active" && new Date(s.endsAt) > new Date() ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger-ink"
                        onClick={async () => {
                          const ok = await confirmAction({ title: "Cancel this period?", description: "If it's the current one, the restaurant loses access straight away.", confirmLabel: "Cancel period", cancelLabel: "Keep period", destructive: true });
                          if (ok) await run(() => api(`/platform/subscriptions/${s.id}/cancel`, { method: "POST" }), "Period cancelled");
                        }}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">{s.status === "cancelled" ? "Cancelled" : "Ended"}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>

        <section className="grid gap-5 border-t pt-5 sm:grid-cols-2">
          <FormField label="Reset owner password" htmlFor="m-pass">
            <div className="flex gap-2">
              <Input id="m-pass" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button
                variant="outline"
                disabled={password.length < 6}
                onClick={() => run(() => api(`/platform/restaurants/${restaurant.id}/owner-password`, { method: "POST", body: { password } }), "Owner password changed").then(() => setPassword(""))}
              >
                Reset
              </Button>
            </div>
          </FormField>
          <FormField label="Access" hint="Disabling signs out everyone at this restaurant.">
            <Button
              variant={isActive ? "outline" : "default"}
              className={isActive ? "text-danger-ink" : ""}
              onClick={async () => {
                if (isActive && !(await confirmAction({ title: `Disable ${restaurant.name}?`, description: "Everyone who works there is locked out until you enable it again.", confirmLabel: "Disable restaurant", destructive: true }))) return;
                await run(async () => {
                  await api(`/platform/restaurants/${restaurant.id}`, { method: "PATCH", body: { isActive: !isActive } });
                  setIsActive(!isActive);
                }, isActive ? "Restaurant disabled" : "Restaurant enabled");
              }}
            >
              {isActive ? "Disable restaurant" : "Enable restaurant"}
            </Button>
          </FormField>
        </section>
      </DialogContent>
    </Dialog>
  );
}
