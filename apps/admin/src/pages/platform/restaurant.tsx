import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Eye } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import { api, formatMoney, type Plan, type RestaurantSummary, type Subscription } from "@workspace/shared";
import { useApi } from "../../lib/hooks";
import { ErrorNote, FormField, PageHeader } from "../../components/bits";
import { FeaturesPanel } from "./features";

interface Overview {
  staffByRole: Record<string, number>;
  staffLogins: number;
  maxStaff: number | null;
  dishes: number;
  tables: number;
  printers: number;
  orders: number;
  lastOrderAt: string | null;
  ordersThisMonth: number;
  salesThisMonth: number;
  openOrders: number;
  createdAt: string;
}

interface OwnerOption {
  id: number;
  name: string;
  login: string | null;
  restaurantId: number | null;
  restaurant: string | null;
}

const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });

/** Everything the platform owner can do for one restaurant, on one page. */
export function RestaurantPage() {
  const id = Number(useParams().id);
  const { data: list, error, reload } = useApi<RestaurantSummary[]>("/platform/restaurants");
  const { data: plans } = useApi<Plan[]>("/platform/plans");
  const restaurant = list?.find((r) => r.id === id);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!list) return <p className="text-muted-foreground">Loading…</p>;
  if (!restaurant)
    return (
      <div>
        <BackLink />
        <p className="mt-4">That restaurant doesn't exist (it may have been deleted).</p>
      </div>
    );

  const sub = restaurant.subscription;
  const left = sub ? Math.ceil((new Date(sub.endsAt).getTime() - Date.now()) / 86_400_000) : null;
  const live = sub?.status === "active" && left !== null && left > 0;

  return (
    <div className="max-w-6xl">
      <BackLink />
      <PageHeader
        title={restaurant.name}
        description={restaurant.address ?? "No address yet"}
        actions={
          <>
            <span
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold",
                !restaurant.isActive ? "bg-muted text-muted-foreground" : live ? "bg-basil/15 text-basil" : "bg-chili/10 text-chili",
              )}
            >
              {!restaurant.isActive ? "Disabled" : live ? `${sub?.planName} · ${left} days left` : "Subscription expired"}
            </span>
            <Button asChild variant="outline">
              <Link to={`/platform/restaurants/${restaurant.id}/view`}>
                <Eye /> View everything
              </Link>
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <DetailsPanel key={restaurant.id} restaurant={restaurant} onSaved={reload} />
          <SubscriptionPanel restaurant={restaurant} plans={(plans ?? []).filter((p) => p.isActive)} onChanged={reload} />
          <Panel title="Features and data" note="Switch features on or off for this restaurant, see how much data each holds, or delete it.">
            <FeaturesPanel restaurant={restaurant} />
          </Panel>
        </div>
        <aside className="space-y-6">
          <OverviewPanel id={restaurant.id} />
          <OwnerPanel restaurant={restaurant} onChanged={reload} />
          <DangerPanel restaurant={restaurant} onChanged={reload} />
        </aside>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/platform/restaurants" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" /> All restaurants
    </Link>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {note && <p className="mb-3 mt-0.5 text-sm text-muted-foreground">{note}</p>}
      <div className={cn(!note && "mt-3")}>{children}</div>
    </section>
  );
}

/** Runs an API call, then says what happened and refreshes. */
async function run(action: () => Promise<unknown>, message: string, after: () => unknown) {
  try {
    await action();
    toast.success(message);
    await after();
    return true;
  } catch (e) {
    toast.error((e as Error).message);
    return false;
  }
}

// ---- Details ----

function DetailsPanel({ restaurant, onSaved }: { restaurant: RestaurantSummary; onSaved: () => unknown }) {
  const [form, setForm] = useState({ name: restaurant.name, phone: restaurant.phone ?? "", address: restaurant.address ?? "", gstin: restaurant.gstin ?? "" });
  const [busy, setBusy] = useState(false);
  const changed =
    form.name !== restaurant.name || form.phone !== (restaurant.phone ?? "") || form.address !== (restaurant.address ?? "") || form.gstin !== (restaurant.gstin ?? "");

  async function save() {
    setBusy(true);
    await run(
      () => api(`/platform/restaurants/${restaurant.id}`, { method: "PATCH", body: { name: form.name.trim(), phone: form.phone.trim() || null, address: form.address.trim() || null, gstin: form.gstin.trim() || null } }),
      "Details saved",
      onSaved,
    );
    setBusy(false);
  }

  return (
    <Panel title="Details" note="These print at the top of every customer bill.">
      <div className="grid gap-4">
        <FormField label="Restaurant name" htmlFor="d-name">
          <Input id="d-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </FormField>
        <FormField label="Address" htmlFor="d-addr">
          <Input id="d-addr" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Phone" htmlFor="d-phone">
            <Input id="d-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </FormField>
          <FormField label="GSTIN" htmlFor="d-gst">
            <Input id="d-gst" className="font-mono uppercase" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
          </FormField>
        </div>
        <div>
          <Button onClick={save} disabled={busy || !changed || !form.name.trim()}>
            Save details
          </Button>
        </div>
      </div>
    </Panel>
  );
}

// ---- Subscription ----

function SubscriptionPanel({ restaurant, plans, onChanged }: { restaurant: RestaurantSummary; plans: Plan[]; onChanged: () => unknown }) {
  const { data: subs, reload } = useApi<Subscription[]>(`/platform/restaurants/${restaurant.id}/subscriptions`);
  const [planId, setPlanId] = useState(String(restaurant.subscription?.planId ?? plans[0]?.id ?? ""));
  const plan = plans.find((p) => String(p.id) === planId);
  const after = async () => {
    await Promise.all([reload(), onChanged()]);
  };

  return (
    <Panel title="Subscription" note="Add a period of a plan. It starts when the current one ends, or today if it has already expired.">
      <div className="flex gap-2">
        <NativeSelect className="w-full" value={planId} onChange={(e) => setPlanId(e.target.value)} aria-label="Plan">
          {plans.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name} · {formatMoney(p.price)} / {p.durationDays} days · up to {p.maxStaff} staff
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          disabled={!plan}
          onClick={() => run(() => api(`/platform/restaurants/${restaurant.id}/subscriptions`, { method: "POST", body: { planId: Number(planId) } }), `Added ${plan!.durationDays} days of ${plan!.name}`, after)}
        >
          Add period
        </Button>
      </div>
      <div className="mt-4 max-h-60 overflow-y-auto rounded-md border">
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
                <TableCell className="tabular text-right">{formatMoney(s.amount)}</TableCell>
                <TableCell className="text-right">
                  {s.status === "active" && new Date(s.endsAt) > new Date() ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-chili"
                      onClick={() => confirm("Cancel this period? If it's the current one, the restaurant loses access.") && run(() => api(`/platform/subscriptions/${s.id}/cancel`, { method: "POST" }), "Period cancelled", after)}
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
      </div>
    </Panel>
  );
}

// ---- Overview ----

function OverviewPanel({ id }: { id: number }) {
  const { data } = useApi<Overview>(`/platform/restaurants/${id}/overview`);
  return (
    <Panel title="At a glance">
      {!data ? (
        <p className="text-sm text-muted-foreground">Counting…</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Fact
              label="Staff logins"
              value={data.maxStaff ? `${data.staffLogins} of ${data.maxStaff}` : String(data.staffLogins)}
              warn={!!data.maxStaff && data.staffLogins >= data.maxStaff}
            />
            <Fact label="Dishes" value={String(data.dishes)} />
            <Fact label="Tables" value={String(data.tables)} />
            <Fact label="Printers" value={String(data.printers)} />
            <Fact label="Orders this month" value={String(data.ordersThisMonth)} />
            <Fact label="Sales this month" value={formatMoney(data.salesThisMonth)} />
            <Fact label="Open orders now" value={String(data.openOrders)} />
            <Fact label="All orders" value={String(data.orders)} />
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            {data.lastOrderAt ? `Last order ${new Date(data.lastOrderAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : "No orders yet"} · set up {date(data.createdAt)}
          </p>
          {Object.keys(data.staffByRole).length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              {Object.entries(data.staffByRole)
                .map(([role, n]) => `${n} ${role}${n === 1 ? "" : "s"}`)
                .join(" · ")}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("tabular text-lg font-semibold", warn && "text-chili")}>{value}</dd>
    </div>
  );
}

// ---- Owner ----

function OwnerPanel({ restaurant, onChanged }: { restaurant: RestaurantSummary; onChanged: () => unknown }) {
  const owner = restaurant.owner;
  const [form, setForm] = useState({ name: owner?.name ?? "", username: owner?.username ?? "", email: owner?.email ?? "" });
  const [password, setPassword] = useState("");
  const changed = !!owner && (form.name !== owner.name || form.username !== (owner.username ?? "") || form.email !== (owner.email ?? ""));

  if (!owner)
    return (
      <Panel title="Owner login">
        <p className="text-sm">This restaurant has no owner login of its own.</p>
        <SharedOwners restaurant={restaurant} onChanged={onChanged} />
      </Panel>
    );

  return (
    <Panel title="Owner login">
      <div className="grid gap-3">
        <FormField label="Name" htmlFor="o-name">
          <Input id="o-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </FormField>
        <FormField label="Username" htmlFor="o-user" hint="What they sign in with. Lower case, no spaces.">
          <Input id="o-user" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().trim() })} />
        </FormField>
        <FormField label="Email (optional)" htmlFor="o-email">
          <Input id="o-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value.trim() })} />
        </FormField>
        <div>
          <Button
            variant="outline"
            disabled={!changed || !form.name.trim() || (!form.username && !form.email)}
            onClick={() => run(() => api(`/platform/restaurants/${restaurant.id}/owner`, { method: "PATCH", body: { name: form.name, username: form.username, email: form.email } }), "Owner saved", onChanged)}
          >
            Save owner
          </Button>
        </div>
        <FormField label="Reset password" htmlFor="o-pass" hint="At least 6 characters. Tell the owner the new one.">
          <div className="flex gap-2">
            <Input id="o-pass" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button
              variant="outline"
              disabled={password.length < 6}
              onClick={async () => (await run(() => api(`/platform/restaurants/${restaurant.id}/owner-password`, { method: "POST", body: { password } }), "Owner password changed", () => undefined)) && setPassword("")}
            >
              Reset
            </Button>
          </div>
        </FormField>
      </div>
      <SharedOwners restaurant={restaurant} onChanged={onChanged} />
    </Panel>
  );
}

/** Owners of other shops who also run this one, with the same login. */
function SharedOwners({ restaurant, onChanged }: { restaurant: RestaurantSummary; onChanged: () => unknown }) {
  const { data: owners } = useApi<OwnerOption[]>("/platform/owners");
  const [pick, setPick] = useState("");
  const linked = restaurant.linkedOwners ?? [];
  const candidates = (owners ?? []).filter((o) => o.restaurantId !== restaurant.id && !linked.some((l) => l.id === o.id));
  const after = async () => {
    setPick("");
    await onChanged();
  };

  return (
    <div className="mt-5 grid gap-2 border-t pt-4">
      <h3 className="text-sm font-semibold">Also run by</h3>
      {linked.length === 0 && <p className="text-sm text-muted-foreground">Only its own owner. Add the owner of another shop to let them switch here with their login.</p>}
      {linked.map((o) => (
        <div key={o.id} className="flex items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate">
            {o.name} <span className="text-muted-foreground">· {o.login}</span>
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="text-chili"
            onClick={() =>
              confirm(`Stop ${o.name} running ${restaurant.name}? Their own shop is unaffected.`) &&
              run(() => api(`/platform/restaurants/${restaurant.id}/owners/${o.id}`, { method: "DELETE" }), `${o.name} no longer runs ${restaurant.name}`, after)
            }
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="flex gap-2">
        <NativeSelect className="w-full" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Owner to add">
          <NativeSelectOption value="">Add an owner of another shop…</NativeSelectOption>
          {candidates.map((o) => (
            <NativeSelectOption key={o.id} value={o.id}>
              {o.name} · {o.login ?? "no login"} · {o.restaurant ?? "no shop"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          disabled={!pick}
          onClick={() => run(() => api(`/platform/restaurants/${restaurant.id}/owners`, { method: "POST", body: { userId: Number(pick) } }), `Added. They can switch to ${restaurant.name} now.`, after)}
        >
          Add
        </Button>
      </div>
    </div>
  );
}

// ---- Disable and delete ----

function DangerPanel({ restaurant, onChanged }: { restaurant: RestaurantSummary; onChanged: () => unknown }) {
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const [confirming, setConfirming] = useState(false);

  return (
    <Panel title="Access and removal">
      <div className="grid gap-4">
        <div>
          <Button
            variant={restaurant.isActive ? "outline" : "default"}
            className={restaurant.isActive ? "text-chili" : ""}
            onClick={() =>
              run(() => api(`/platform/restaurants/${restaurant.id}`, { method: "PATCH", body: { isActive: !restaurant.isActive } }), restaurant.isActive ? "Restaurant disabled" : "Restaurant enabled", onChanged)
            }
          >
            {restaurant.isActive ? "Disable restaurant" : "Enable restaurant"}
          </Button>
          <p className="mt-1.5 text-xs text-muted-foreground">Disabling signs out everyone at this restaurant. Nothing is deleted.</p>
        </div>

        <div className="border-t pt-4">
          {!confirming ? (
            <Button variant="outline" className="text-chili" onClick={() => setConfirming(true)}>
              Delete restaurant…
            </Button>
          ) : (
            <form
              className="rounded-md bg-chili/10 p-3 text-sm"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run(() => api(`/platform/restaurants/${restaurant.id}`, { method: "DELETE", body: { confirm: typed } }), `${restaurant.name} deleted`, () => undefined)) navigate("/platform/restaurants");
              }}
            >
              <p className="font-semibold text-chili">This deletes the restaurant with all its staff logins, menu, tables, orders and expenses. It can't be undone.</p>
              <p className="mt-1">
                Type <span className="font-mono">{restaurant.name}</span> to confirm.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Input className="h-8 w-full bg-card" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Restaurant name" />
                <Button size="sm" variant="destructive" disabled={typed.trim() !== restaurant.name.trim()}>
                  Delete for good
                </Button>
                <Button size="sm" type="button" variant="ghost" onClick={() => setConfirming(false)}>
                  Keep it
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Panel>
  );
}
