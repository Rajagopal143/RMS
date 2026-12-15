import { Fragment, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import {
  featureInfo,
  formatMoney,
  monthLabel,
  talkTime,
  type FeatureState,
  type RestaurantSummary,
  type Subscription,
  type VoiceSessionUsage,
  type VoiceTotals,
} from "@workspace/shared";
import { useApi } from "../../lib/hooks";
import { ColorDot, ErrorNote, PageHeader } from "../../components/bits";

interface Totals {
  orders: number;
  sales: number;
}

interface Profile {
  restaurant: RestaurantSummary;
  staff: { id: number; name: string; username: string | null; email: string | null; role: string; isActive: boolean; createdAt: string; categories: string[] }[];
  menu: { dishes: number; veg: number; soldOut: number; uncategorised: number; categories: { id: number; name: string; color: string; dishes: number; cooks: number }[] };
  tables: { count: number; seats: number };
  printers: { id: number; name: string; purpose: string; connection: string; address: string; paperWidth: number; paperHeight: number | null; isActive: boolean; categories: string[] }[];
  orders: {
    today: Totals;
    thisMonth: Totals;
    lastMonth: Totals;
    allTime: Totals;
    average: number;
    byType: { type: string; orders: number; sales: number }[];
    payment: { cash: number; upi: number; card: number; unpaid: number };
    topDishes: { name: string; qty: number; sales: number }[];
    open: number;
    lastAt: string | null;
  };
  expenses: { thisMonth: number; allTime: number };
  voice: { months: (VoiceTotals & { month: string })[] };
}

const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", cashier: "Cashier", waiter: "Waiter", cook: "Cook", packer: "Packing" };
const TYPE: Record<string, string> = { dine_in: "Dine-in", takeaway: "Takeaway", delivery: "Delivery" };
const thousands = (n: number) => n.toLocaleString("en-IN");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/** Everything about one restaurant, read-only: for the platform owner. */
export function RestaurantViewPage() {
  const id = Number(useParams().id);
  const { data: list, error: listError } = useApi<RestaurantSummary[]>("/platform/restaurants");
  const { data: profile, error } = useApi<Profile>(`/platform/restaurants/${id}/profile`);
  const { data: subs } = useApi<Subscription[]>(`/platform/restaurants/${id}/subscriptions`);
  const { data: features } = useApi<FeatureState[]>(`/platform/restaurants/${id}/features`);
  const restaurant = list?.find((r) => r.id === id);

  if (error || listError) return <ErrorNote>{error ?? listError}</ErrorNote>;
  if (!list || !profile) return <p className="text-muted-foreground">Loading…</p>;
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
  const { orders, expenses, voice } = profile;
  const profit = orders.thisMonth.sales - expenses.thisMonth;
  const thisMonth = new Date().toISOString().slice(0, 7);
  const voiceNow = voice.months.find((m) => m.month === thisMonth);
  const paidTotal = orders.payment.cash + orders.payment.upi + orders.payment.card + orders.payment.unpaid;

  return (
    <div className="max-w-6xl">
      <BackLink />
      <PageHeader
        title={restaurant.name}
        description={restaurant.address ?? "No address yet"}
        actions={
          <>
            <span
              className={cn("rounded-full px-3 py-1 text-xs font-semibold", !restaurant.isActive ? "bg-muted text-muted-foreground" : live ? "bg-basil/15 text-basil" : "bg-chili/10 text-chili")}
            >
              {!restaurant.isActive ? "Disabled" : live ? `${sub?.planName} · ${left} days left` : "Subscription expired"}
            </span>
            <Button asChild variant="outline">
              <Link to={`/platform/restaurants/${id}`}>
                <Pencil /> Edit
              </Link>
            </Button>
          </>
        }
      />

      {/* This month in five numbers. */}
      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-5 [&>*]:bg-card">
        <Stat label="Sales this month" value={formatMoney(orders.thisMonth.sales)} note={`${orders.thisMonth.orders} orders`} />
        <Stat label="Spending this month" value={formatMoney(expenses.thisMonth)} note="salaries paid included" />
        <Stat label={profit < 0 ? "Loss this month" : "Profit this month"} value={formatMoney(Math.abs(profit))} tone={profit < 0 ? "bad" : "good"} />
        <Stat label="Open orders now" value={String(orders.open)} note={orders.lastAt ? `last order ${when(orders.lastAt)}` : "no orders yet"} />
        <Stat label="Voice bill this month" value={formatMoney(voiceNow?.chargePaise ?? 0)} note={voiceNow ? `${voiceNow.sessions} conversations · ${talkTime(voiceNow.seconds)}` : "not used"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Details">
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-sm">
            <Row label="Name" value={restaurant.name} />
            <Row label="Phone" value={restaurant.phone} />
            <Row label="Address" value={restaurant.address} />
            <Row label="GSTIN" value={restaurant.gstin} mono />
            <Row label="Status" value={restaurant.isActive ? "Enabled" : "Disabled"} />
            <Row label="Set up" value={day(restaurant.createdAt)} />
            <Row label="Restaurant id" value={String(restaurant.id)} mono />
          </dl>
        </Panel>

        <Panel title="Owner and plan">
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-sm">
            <Row label="Owner" value={restaurant.owner?.name ?? restaurant.ownerName} />
            <Row label="Sign-in" value={restaurant.owner?.username ?? restaurant.owner?.email ?? restaurant.ownerEmail} mono />
            <Row label="Email" value={restaurant.owner?.email} />
            <Row label="Also run by" value={restaurant.linkedOwners?.length ? restaurant.linkedOwners.map((o) => o.name).join(", ") : "No one else"} />
            <Row label="Plan" value={sub ? `${sub.planName} · ${live ? `${left} days left` : "ended"}` : "None"} />
            <Row label="Runs until" value={sub ? day(sub.endsAt) : null} />
            <Row label="Staff logins" value={`${profile.staff.filter((s) => s.role !== "owner" && s.isActive).length} active`} />
          </dl>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6">
        <Panel title="Orders and sales">
          <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead className="text-right">Sales</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(
                    [
                      ["Today", orders.today],
                      ["This month", orders.thisMonth],
                      ["Last month", orders.lastMonth],
                      ["All time", orders.allTime],
                    ] as const
                  ).map(([label, t]) => (
                    <TableRow key={label}>
                      <TableCell>{label}</TableCell>
                      <TableCell className="tabular text-right">{thousands(t.orders)}</TableCell>
                      <TableCell className="tabular text-right">{formatMoney(t.sales)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="mt-2 text-xs text-muted-foreground">Average order this month {formatMoney(orders.average)}. Cancelled orders aren't counted.</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Spending: {formatMoney(expenses.thisMonth)} this month, {formatMoney(expenses.allTime)} all time.
              </p>
            </div>
            <div className="grid gap-4 text-sm">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">This month by type</p>
                {orders.byType.length === 0 && <p className="text-muted-foreground">No orders this month.</p>}
                {orders.byType.map((t) => (
                  <p key={t.type} className="flex justify-between">
                    <span>
                      {TYPE[t.type] ?? t.type} <span className="text-muted-foreground">· {t.orders}</span>
                    </span>
                    <span className="tabular">{formatMoney(t.sales)}</span>
                  </p>
                ))}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">This month by payment</p>
                {paidTotal === 0 && <p className="text-muted-foreground">Nothing yet.</p>}
                {(
                  [
                    ["Cash", orders.payment.cash],
                    ["UPI", orders.payment.upi],
                    ["Card", orders.payment.card],
                    ["Not paid yet", orders.payment.unpaid],
                  ] as const
                )
                  .filter(([, v]) => v > 0)
                  .map(([label, v]) => (
                    <p key={label} className="flex justify-between">
                      <span>{label}</span>
                      <span className="tabular">{formatMoney(v)}</span>
                    </p>
                  ))}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Best sellers this month</p>
                {orders.topDishes.length === 0 && <p className="text-muted-foreground">Nothing sold yet.</p>}
                {orders.topDishes.map((d) => (
                  <p key={d.name} className="flex justify-between">
                    <span>
                      {d.name} <span className="text-muted-foreground">× {d.qty}</span>
                    </span>
                    <span className="tabular">{formatMoney(d.sales)}</span>
                  </p>
                ))}
              </div>
            </div>
          </div>
        </Panel>

        <Panel title="Voice assistant usage" note="Measured as each conversation passes through your server: what Google charges and what you bill (the margin is set under Voice usage).">
          <VoiceMonths id={id} months={voice.months} />
        </Panel>

        <Panel title="Subscription history">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plan</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(subs ?? []).map((s) => (
                <TableRow key={s.id} className={s.status === "cancelled" ? "opacity-50" : ""}>
                  <TableCell>{s.planName}</TableCell>
                  <TableCell className="tabular text-xs">{day(s.startsAt)}</TableCell>
                  <TableCell className="tabular text-xs">{day(s.endsAt)}</TableCell>
                  <TableCell className="text-xs">{s.status === "cancelled" ? "Cancelled" : new Date(s.endsAt) > new Date() ? "Running" : "Ended"}</TableCell>
                  <TableCell className="tabular text-right">{formatMoney(s.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>

        <Panel title={`People (${profile.staff.length})`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Sign-in</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Cooks for</TableHead>
                <TableHead>Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profile.staff.map((s) => (
                <TableRow key={s.id} className={cn(!s.isActive && "opacity-50")}>
                  <TableCell className="font-medium">
                    {s.name}
                    {!s.isActive && <span className="ml-2 text-xs text-muted-foreground">switched off</span>}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{s.username ?? s.email}</TableCell>
                  <TableCell>{ROLE[s.role] ?? s.role}</TableCell>
                  <TableCell className="text-xs">{s.role === "cook" ? (s.categories.length ? s.categories.join(", ") : <span className="text-chili">no category</span>) : ""}</TableCell>
                  <TableCell className="tabular text-xs">{day(s.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title={`Menu (${profile.menu.dishes} dishes)`}>
            <p className="mb-2 text-xs text-muted-foreground">
              {profile.menu.veg} veg · {profile.menu.dishes - profile.menu.veg} non-veg · {profile.menu.soldOut} sold out
              {profile.menu.uncategorised > 0 && <span className="text-chili"> · {profile.menu.uncategorised} with no category</span>}
            </p>
            {profile.menu.categories.length === 0 ? (
              <p className="text-sm text-muted-foreground">No categories yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Dishes</TableHead>
                    <TableHead className="text-right">Cooks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {profile.menu.categories.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5">
                          <ColorDot color={c.color} /> {c.name}
                        </span>
                      </TableCell>
                      <TableCell className="tabular text-right">{c.dishes}</TableCell>
                      <TableCell className={cn("tabular text-right", c.cooks === 0 && c.dishes > 0 && "font-semibold text-chili")}>{c.cooks}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>

          <Panel title="Tables and printers">
            <p className="mb-3 text-sm">
              {profile.tables.count} {profile.tables.count === 1 ? "table" : "tables"} · {profile.tables.seats} seats
            </p>
            {profile.printers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No printers set up.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {profile.printers.map((p) => (
                  <li key={p.id} className={cn(!p.isActive && "opacity-50")}>
                    <p className="font-medium">
                      {p.name} <span className="text-xs font-normal text-muted-foreground">· {p.purpose === "kot" ? "kitchen tickets" : "bills"}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {p.connection} · {p.address || "system default"} · {p.paperWidth} × {p.paperHeight ? `${p.paperHeight} mm` : "auto"}
                      {p.categories.length > 0 && ` · ${p.categories.join(", ")}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Features" note="What's switched on for this restaurant, and how much data each holds.">
          <div className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
            {(features ?? []).map((f) => (
              <p key={f.key} className="flex items-baseline justify-between gap-3 text-sm">
                <span className={cn(!f.enabled && "text-muted-foreground line-through")}>{featureInfo(f.key).label}</span>
                <span className="tabular text-xs text-muted-foreground">{f.enabled ? (f.tables.length > 0 ? `${thousands(f.rows)} rows` : "on") : "off"}</span>
              </p>
            ))}
          </div>
        </Panel>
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

function Row({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 break-words", mono && "font-mono text-xs", !value && "text-muted-foreground")}>{value || "—"}</dd>
    </>
  );
}

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "good" | "bad" }) {
  return (
    <div className="px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("tabular mt-1 truncate text-xl font-bold", tone === "good" && "text-basil", tone === "bad" && "text-chili")}>{value}</p>
      {note && <p className="mt-0.5 truncate text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Six months of voice use; open a month to see each conversation. */
function VoiceMonths({ id, months }: { id: number; months: (VoiceTotals & { month: string })[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (months.length === 0) return <p className="text-sm text-muted-foreground">No voice conversations in the last six months.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead />
          <TableHead>Month</TableHead>
          <TableHead className="text-right">Conversations</TableHead>
          <TableHead className="text-right">Talk time</TableHead>
          <TableHead className="text-right">Tokens in / out</TableHead>
          <TableHead className="text-right">Google's cost</TableHead>
          <TableHead className="text-right">Billed</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {months.map((m) => (
          <Fragment key={m.month}>
            <TableRow className="cursor-pointer" onClick={() => setOpen(open === m.month ? null : m.month)}>
              <TableCell className="w-6">{open === m.month ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</TableCell>
              <TableCell className="font-medium">{monthLabel(m.month)}</TableCell>
              <TableCell className="tabular text-right">{m.sessions}</TableCell>
              <TableCell className="tabular text-right">{talkTime(m.seconds)}</TableCell>
              <TableCell className="tabular text-right text-xs">
                {thousands(m.textInTokens + m.audioInTokens + m.imageInTokens)} / {thousands(m.textOutTokens + m.audioOutTokens)}
              </TableCell>
              <TableCell className="tabular text-right">{formatMoney(m.googlePaise)}</TableCell>
              <TableCell className="tabular text-right font-semibold">{formatMoney(m.chargePaise)}</TableCell>
            </TableRow>
            {open === m.month && (
              <TableRow>
                <TableCell colSpan={7} className="bg-muted/40">
                  <VoiceSessions id={id} month={m.month} />
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

function VoiceSessions({ id, month }: { id: number; month: string }) {
  const { data, error } = useApi<VoiceSessionUsage[]>(`/platform/voice/usage/${id}?month=${month}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="max-h-72 overflow-y-auto text-xs">
      {data.map((s) => (
        <p key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border/50 py-1.5 last:border-0">
          <span>
            {when(s.startedAt)} · {s.by ?? "someone"}
          </span>
          <span className="tabular text-muted-foreground">
            {talkTime(s.seconds)} · {s.turns} turns · Google {formatMoney(s.googlePaise)} · {s.marginPercent}% margin
          </span>
          <span className="tabular font-semibold">{formatMoney(s.chargePaise)}</span>
        </p>
      ))}
    </div>
  );
}
