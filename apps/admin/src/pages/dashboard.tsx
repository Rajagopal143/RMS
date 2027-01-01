import type { ReactNode } from "react";
import { Link } from "react-router";
import { Armchair, Ban, CheckCheck, ChefHat, CircleDollarSign, Clock3, Download, Flame, PackageCheck, Plus, ReceiptText, SlidersHorizontal, UsersRound, Utensils, Wallet, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { CountUp, Parallax, Reveal, Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { Switch } from "@workspace/ui/components/switch";
import { cn } from "@workspace/ui/lib/utils";
import { money, moneyCompact, moneyWhole, ORDER_TYPE_LABEL, type Order, type Overview } from "@workspace/shared";
import { useBootstrap, useSession } from "../lib/session";
import { itemCount, ago, clock, dayLabel, isSavedRange, resolveRange, todayIso, useApi, useNow, usePersisted, useRealtime, type SavedRange } from "../lib/hooks";
import { downloadCsv } from "../lib/csv";
import { ColorDot, Delta, ErrorNote, PageHeader, PageSkeleton, StatCard, StatusPill } from "../components/bits";
import { BarList, ChartPanel, ColumnsChart, Panel, TrendChart } from "../components/charts";
import { DateRangePicker } from "../components/date-range";

const SECTIONS = [
  { id: "live", label: "Right now" },
  { id: "trend", label: "Sales trend" },
  { id: "mix", label: "Order types and payment" },
  { id: "items", label: "Popular foods" },
  { id: "hours", label: "Busiest hours" },
  { id: "monthly", label: "Monthly sales" },
  { id: "categories", label: "Category performance" },
  { id: "recent", label: "Recent orders" },
  { id: "activity", label: "Activity" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
const monthLabel = (key: string, long = false) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", long ? { month: "long", year: "numeric" } : { month: "short" });

export function DashboardPage() {
  const { user } = useSession();
  const { data: setup } = useBootstrap();
  const [saved, setSaved] = usePersisted<SavedRange>("dashboard.range", { preset: "today" }, isSavedRange);
  const [hidden, setHidden] = usePersisted<SectionId[]>("dashboard.hidden", [], Array.isArray);
  const range = resolveRange(saved);
  const overview = useApi<Overview>(`/reports/overview?from=${range.from}&to=${range.to}`);
  const recent = useApi<Order[]>("/orders?limit=12");
  const now = useNow();
  useRealtime((e) => {
    void recent.reload();
    if (e.type !== "item.updated") void overview.reload();
  });

  const show = (id: SectionId) => !hidden.includes(id);
  const data = overview.data;
  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  function exportCsv() {
    if (!data) return;
    const rupees = (p: number) => p / 100;
    downloadCsv(`rms-sales-${range.from}-to-${range.to}.csv`, [
      ["Sales report", setup!.restaurant.name],
      ["From", range.from],
      ["To", range.to],
      [],
      ["Summary", "Value"],
      ["Sales (₹)", rupees(data.current.revenue)],
      ["Expenses (₹)", rupees(data.current.expenses)],
      ["Net (₹)", rupees(data.current.revenue - data.current.expenses)],
      ["Discounts given (₹)", rupees(data.current.discount)],
      ["Orders", data.current.orders],
      ["Completed orders", data.current.completed],
      ["Cancelled orders", data.current.cancelled],
      [],
      [data.bucket === "hour" ? "Hour" : "Date", "Orders", "Sales (₹)"],
      ...data.series.map((s) => [data.bucket === "hour" ? `${s.key}:00` : s.key, s.orders, rupees(s.revenue)]),
      [],
      ["Order type", "Orders", "Sales (₹)"],
      ...data.byType.map((t) => [ORDER_TYPE_LABEL[t.type], t.orders, rupees(t.revenue)]),
      [],
      ["Payment", "Orders", "Sales (₹)"],
      ...data.byPayment.map((p) => [p.mode?.toUpperCase() ?? "Not paid yet", p.orders, rupees(p.revenue)]),
      [],
      ["Food", "Quantity", "Sales (₹)"],
      ...data.topItems.map((i) => [i.name, i.qty, rupees(i.revenue)]),
    ]);
  }

  return (
    <div className="relative">
      <Parallax distance={90} className="pointer-events-none absolute -top-24 right-0 -z-10 h-72 w-[32rem] max-w-full rounded-full bg-gradient-to-bl from-royal/15 via-teal/8 to-transparent blur-3xl" />
      <PageHeader
        title={`${greeting}, ${user!.name.replace(/\s*\(.*\)/, "")}`}
        description={`How ${setup!.restaurant.name} is doing.`}
        actions={
          <>
            <DateRangePicker value={saved} onChange={setSaved} maxDays={92} />
            <Button variant="outline" onClick={exportCsv} disabled={!data}>
              <Download /> Export
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline">
                  <SlidersHorizontal /> Customise
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-1.5">
                <p className="px-3 pt-2 pb-1.5 text-xs text-muted-foreground">Sections to show on this computer</p>
                {SECTIONS.map((s) => (
                  <label key={s.id} className="flex min-h-9 cursor-pointer items-center justify-between rounded-lg px-3 text-sm hover:bg-muted">
                    {s.label}
                    <Switch checked={show(s.id)} onCheckedChange={(on) => setHidden(on ? hidden.filter((h) => h !== s.id) : [...hidden, s.id])} />
                  </label>
                ))}
              </PopoverContent>
            </Popover>
            <Button asChild>
              <Link to="/pos">
                <Plus /> New order
              </Link>
            </Button>
          </>
        }
      />
      {overview.error && <ErrorNote onRetry={() => void overview.reload()}>{overview.error}</ErrorNote>}
      {!data && !overview.error && <PageSkeleton />}
      {data && (
        // While new numbers load, the old ones stay in place, dimmed.
        <div className={cn("space-y-5 transition-opacity duration-200", overview.loading && "opacity-60")} aria-busy={overview.loading}>
          <Kpis data={data} />
          {show("live") && <RightNow live={data.live} />}

          <Row>
            {show("trend") && (
              <Reveal className={cn(show("mix") ? "xl:col-span-2" : "xl:col-span-3")}>
                <Trend data={data} range={range} now={now} />
              </Reveal>
            )}
            {show("mix") && (
              <Reveal delay={0.06} className={show("trend") ? "" : "xl:col-span-3"}>
                <Mix data={data} />
              </Reveal>
            )}
          </Row>

          <Row columns={2}>
            {show("items") && (
              <Reveal>
                <Panel title="Popular foods" note="By number sold">
                  {data.topItems.length === 0 ? <Nothing /> : <BarList rows={data.topItems.slice(0, 7).map((i) => ({ key: i.name, label: i.name, value: i.qty, text: String(i.qty), detail: money(i.revenue) }))} />}
                </Panel>
              </Reveal>
            )}
            {show("categories") && (
              <Reveal>
                <Panel title="Category performance" note="By sales before discounts, with the average time from order to cooked">
                  {data.byCategory.length === 0 ? (
                    <Nothing />
                  ) : (
                    <BarList
                      rows={data.byCategory.map((c) => {
                        const category = setup!.categories.find((x) => x.id === c.categoryId);
                        return {
                          key: String(c.categoryId),
                          label: (
                            <span className="inline-flex items-center gap-2">
                              <ColorDot color={category?.color ?? "#8a96b3"} /> {category?.name ?? "No category"}
                            </span>
                          ),
                          value: c.revenue,
                          text: money(c.revenue),
                          detail: `${c.qty} sold${c.avgCookMinutes === null || c.categoryId === null ? "" : ` · ${c.avgCookMinutes} min`}`,
                        };
                      })}
                    />
                  )}
                </Panel>
              </Reveal>
            )}
            {show("hours") && (
              <Reveal>
                <BusiestHours data={data} />
              </Reveal>
            )}
            {show("monthly") && (
              <Reveal>
                <ChartPanel title="Monthly sales" note={<MonthNote data={data} />} columns={["Month", "Orders", "Sales"]} rows={data.monthly.map((m) => [monthLabel(m.month, true), m.orders, money(m.revenue)])}>
                  <ColumnsChart unit="sales" format={moneyWhole} axisFormat={moneyCompact} points={data.monthly.map((m) => ({ label: monthLabel(m.month), title: monthLabel(m.month, true), value: m.revenue, detail: `${m.orders} ${m.orders === 1 ? "order" : "orders"}` }))} />
                </ChartPanel>
              </Reveal>
            )}
            {show("recent") && (
              <Reveal>
                <RecentOrders orders={recent.data ?? []} now={now} />
              </Reveal>
            )}
            {show("activity") && (
              <Reveal>
                <Activity orders={recent.data ?? []} now={now} />
              </Reveal>
            )}
          </Row>
        </div>
      )}
    </div>
  );
}

function Row({ columns = 3, children }: { columns?: 2 | 3; children: ReactNode }) {
  return <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-5 empty:hidden", columns === 3 ? "xl:grid-cols-3" : "lg:grid-cols-2")}>{children}</div>;
}

const Nothing = () => <p className="py-10 text-center text-sm text-muted-foreground">No orders in this period.</p>;

function previousName(data: Overview) {
  const { from, to, partial } = data.previous;
  if (data.bucket === "hour") return partial ? "Yesterday by this time" : dayLabel(from);
  return `${dayLabel(from)} – ${dayLabel(to)}`;
}

function Kpis({ data }: { data: Overview }) {
  const { current, previous } = data;
  const net = current.revenue - current.expenses;
  const average = current.orders ? Math.round(current.revenue / current.orders) : null;
  const averageBefore = previous.orders ? Math.round(previous.revenue / previous.orders) : 0;
  const versus = `vs ${moneyWhole(previous.revenue)}, ${previousName(data).toLowerCase().startsWith("yesterday") ? "yesterday by this time" : previousName(data)}`;
  return (
    <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StaggerItem className="max-lg:col-span-2 lg:col-span-2">
        <StatCard
          tone="navy"
          label="Total sales"
          icon={CircleDollarSign}
          value={current.revenue}
          format={moneyWhole}
          footer={
            <>
              <Delta now={current.revenue} before={previous.revenue} onDark /> {previous.revenue > 0 && versus}
            </>
          }
        />
      </StaggerItem>
      <StaggerItem>
        <StatCard label="Orders" icon={ReceiptText} value={current.orders} footer={<Delta now={current.orders} before={previous.orders} />} />
      </StaggerItem>
      <StaggerItem>
        <StatCard label="Average bill" icon={Utensils} value={average} format={moneyWhole} footer={average !== null && <Delta now={average} before={averageBefore} />} />
      </StaggerItem>
      <StaggerItem>
        <StatCard label="Completed" icon={CheckCheck} value={current.completed} footer={current.completed === 0 ? "None finished yet" : current.avgMinutes === null ? "Paid or handed over" : `${current.avgMinutes} min on average`} />
      </StaggerItem>
      <StaggerItem>
        <StatCard label="Cancelled" icon={Ban} value={current.cancelled} footer={<Delta now={current.cancelled} before={previous.cancelled} goodWhen="down" />} />
      </StaggerItem>
      <StaggerItem>
        <StatCard label="Expenses" icon={Wallet} value={current.expenses} format={moneyWhole} footer={`${net < 0 ? "Loss" : "Net"} ${moneyWhole(Math.abs(net))}`} />
      </StaggerItem>
      <StaggerItem>
        <StatCard label="Customers" icon={UsersRound} value={current.customers} footer="With a phone number on the order" />
      </StaggerItem>
    </Stagger>
  );
}

function RightNow({ live }: { live: Overview["live"] }) {
  const cells: { label: string; value: number; of?: number; icon: LucideIcon; to: string; cls: string }[] = [
    { label: "In queue", value: live.queued, icon: ChefHat, to: "/orders", cls: "text-muted-foreground" },
    { label: "Cooking", value: live.cooking, icon: Flame, to: "/orders", cls: "text-warning-ink" },
    { label: "Ready", value: live.ready, icon: PackageCheck, to: "/orders", cls: "text-success-ink" },
    { label: "Awaiting bill", value: live.awaitingBill, icon: Clock3, to: "/tables", cls: "text-royal" },
    { label: "Tables in use", value: live.tablesOccupied, of: live.tablesTotal, icon: Armchair, to: "/tables", cls: "text-teal" },
  ];
  return (
    <Reveal className="glass-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 px-4 pt-4 sm:px-5">
        <h2 className="font-semibold">Right now</h2>
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular">{moneyWhole(live.openValue)}</span> in open orders
        </p>
      </div>
      <div className="grid grid-cols-2 gap-1 p-2 sm:grid-cols-5">
        {cells.map((c) => (
          <Link key={c.label} to={c.to} className="flex items-center gap-3 rounded-xl px-3 py-3 transition-colors last:max-sm:col-span-2 hover:bg-royal-soft/70">
            <c.icon className={cn("size-5 shrink-0", c.cls)} />
            <span>
              <span className="block text-xl leading-6 font-bold">
                <CountUp value={c.value} />
                {c.of !== undefined && <span className="text-sm font-medium text-muted-foreground"> of {c.of}</span>}
              </span>
              <span className="text-xs text-muted-foreground">{c.label}</span>
            </span>
          </Link>
        ))}
      </div>
    </Reveal>
  );
}

function Trend({ data, range, now }: { data: Overview; range: { from: string; to: string }; now: number }) {
  const hourly = data.bucket === "hour";
  const isToday = hourly && range.from === todayIso();
  const thisHour = new Date(now).getHours();
  const label = (key: string) => (hourly ? hourLabel(Number(key)) : dayLabel(key));
  const currentName = isToday ? "Today" : hourly ? dayLabel(range.from) : `${dayLabel(range.from)} – ${dayLabel(range.to)}`;
  const earlier = hourly && data.previous.partial ? "Yesterday" : previousName(data);
  return (
    <ChartPanel
      title="Sales trend"
      note={hourly ? "By the hour each order was placed" : "By the day each order was placed"}
      columns={[hourly ? "Hour" : "Day", "Orders", currentName, earlier]}
      rows={data.series.map((s) => [label(s.key), s.orders, money(s.revenue), s.previous === null ? "—" : money(s.previous)])}
    >
      <TrendChart
        format={money}
        axisFormat={moneyCompact}
        currentName={currentName}
        previousName={earlier}
        points={data.series.map((s) => ({
          label: label(s.key),
          value: isToday && Number(s.key) > thisHour ? null : s.revenue,
          previous: s.previous,
          orders: s.orders,
        }))}
      />
    </ChartPanel>
  );
}

function Mix({ data }: { data: Overview }) {
  return (
    <Panel title="Order types and payment" note="By sales">
      {data.byType.length === 0 ? (
        <Nothing />
      ) : (
        <div className="space-y-6">
          <BarList rows={data.byType.map((t) => ({ key: t.type, label: ORDER_TYPE_LABEL[t.type], value: t.revenue, text: money(t.revenue), detail: `${t.orders} ${t.orders === 1 ? "order" : "orders"}` }))} />
          <hr />
          <BarList
            rows={data.byPayment.map((p) => ({
              key: p.mode ?? "none",
              label: p.mode === null ? "Not paid yet" : p.mode === "upi" ? "UPI" : p.mode === "cash" ? "Cash" : "Card",
              value: p.revenue,
              text: money(p.revenue),
              detail: `${p.orders} ${p.orders === 1 ? "order" : "orders"}`,
            }))}
          />
        </div>
      )}
    </Panel>
  );
}

function BusiestHours({ data }: { data: Overview }) {
  const active = data.byHour.filter((h) => h.orders > 0);
  const busiest = active.reduce<(typeof active)[number] | null>((best, h) => (!best || h.orders > best.orders ? h : best), null);
  // Trim the hours the restaurant is shut, but always keep a readable span.
  const first = Math.max(0, Math.min((active[0]?.hour ?? 9) - 1, 15));
  const last = Math.min(23, Math.max((active.at(-1)?.hour ?? 22) + 1, first + 8));
  const hours = data.byHour.slice(first, last + 1);
  return (
    <ChartPanel title="Busiest hours" note={busiest ? `Most orders between ${hourLabel(busiest.hour)} and ${hourLabel((busiest.hour + 1) % 24)}` : "Orders by hour of the day"} columns={["Hour", "Orders"]} rows={hours.map((h) => [hourLabel(h.hour), h.orders])}>
      {busiest ? (
        <ColumnsChart wholeNumbers unit="orders" format={String} axisFormat={String} points={hours.map((h) => ({ label: hourLabel(h.hour), title: `${hourLabel(h.hour)} – ${hourLabel((h.hour + 1) % 24)}`, value: h.orders }))} />
      ) : (
        <Nothing />
      )}
    </ChartPanel>
  );
}

function MonthNote({ data }: { data: Overview }) {
  const month = data.monthly.at(-1);
  return month ? <>{moneyWhole(month.revenue)} so far this month</> : null;
}

const orderPlace = (o: Order) => (o.tableNo ? `Table ${o.tableNo}` : ORDER_TYPE_LABEL[o.type]);

function RecentOrders({ orders, now }: { orders: Order[]; now: number }) {
  return (
    <Panel
      title="Recent orders"
      action={
        <Button variant="ghost" size="sm" asChild>
          <Link to="/orders">See all</Link>
        </Button>
      }
    >
      {orders.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Your first order will show here.</p>
      ) : (
        <ul className="-mx-2">
          {orders.slice(0, 7).map((o) => (
            <li key={o.id}>
              <Link to={`/orders?order=${o.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm transition-colors hover:bg-royal-soft/60">
                <span className="w-12 font-semibold tabular">#{o.orderNo}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.customerName || orderPlace(o)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {itemCount(o)} · {ago(o.createdAt, now)} ago
                  </span>
                </span>
                <StatusPill status={o.status} />
                <span className="w-24 text-right font-semibold tabular max-sm:hidden">{money(o.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** What happened lately, built from the times recorded on each order. */
function Activity({ orders, now }: { orders: Order[]; now: number }) {
  const events = orders
    .flatMap((o) => {
      const cooked = o.items.length > 0 && o.items.every((i) => i.doneAt) ? o.items.map((i) => i.doneAt!).sort().at(-1)! : null;
      return [
        { id: `${o.id}-new`, at: o.createdAt, icon: ReceiptText, cls: "bg-royal-soft text-royal", text: `Order #${o.orderNo} placed`, detail: orderPlace(o) },
        ...(cooked && o.items.some((i) => i.startedAt) ? [{ id: `${o.id}-cooked`, at: cooked, icon: ChefHat, cls: "bg-warning-soft text-warning-ink", text: `Order #${o.orderNo} cooked`, detail: orderPlace(o) }] : []),
        ...(o.completedAt ? [{ id: `${o.id}-done`, at: o.completedAt, icon: CheckCheck, cls: "bg-success-soft text-success-ink", text: `Order #${o.orderNo} completed`, detail: `${money(o.total)}${o.paymentMode ? ` by ${o.paymentMode.toUpperCase()}` : ""}` }] : []),
      ];
    })
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 7);
  return (
    <Panel title="Activity" note="From your latest orders">
      {events.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Nothing has happened yet.</p>
      ) : (
        <ol className="relative space-y-4 before:absolute before:inset-y-4 before:left-4 before:w-px before:bg-border">
          {events.map((e) => (
            <li key={e.id} className="relative flex items-center gap-3 text-sm">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-card", e.cls)}>
                <e.icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.text}</span>
                <span className="block truncate text-xs text-muted-foreground">{e.detail}</span>
              </span>
              <time dateTime={e.at} title={new Date(e.at).toLocaleString("en-IN")} className="shrink-0 text-xs text-muted-foreground">
                {now - new Date(e.at).getTime() < 3_600_000 ? `${ago(e.at, now)} ago` : clock(e.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
