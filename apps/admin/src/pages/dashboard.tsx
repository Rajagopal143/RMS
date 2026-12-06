import { useState } from "react";
import { Banknote, Clock, HandCoins, Hourglass, ReceiptText, ShoppingBag, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import {
  formatMoney,
  monthLabel,
  ORDER_TYPE_LABEL,
  type ExpenseSummary,
  type ExpenseTag,
  type MonthlyProfit,
  type OrderType,
  type ReportTrend,
} from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { todayIso, useApi, useRealtime } from "../lib/hooks";
import { ErrorNote, PageHeader } from "../components/bits";
import { CHART, ChartCard, headline, HourChart, Legend, Nothing, ProfitChart, RankBars, SalesExpenseChart, signed, SplitBar, Tile, type Period } from "../components/report-charts";

interface Summary {
  orders: number;
  revenue: number;
  avgMinutes: number | null;
  expenses: number;
  byType: { type: OrderType; orders: number; revenue: number }[];
  byPayment: { mode: string | null; revenue: number }[];
  topItems: { name: string; qty: number; revenue: number }[];
  byCategory: { categoryId: number | null; qty: number; avgCookMinutes: number | null }[];
}

const PAYMENT: Record<string, { name: string; color: string }> = {
  cash: { name: "Cash", color: CHART.cash },
  upi: { name: "UPI", color: CHART.upi },
  card: { name: "Card", color: CHART.card },
  none: { name: "Not paid yet", color: CHART.other },
};

const TREND_LEGEND = [
  { name: "Sales", color: CHART.sales },
  { name: "Expenses", color: CHART.expenses },
];
const PROFIT_LEGEND = [
  { name: "Profit (above the line)", color: CHART.profit },
  { name: "Loss (below the line)", color: CHART.loss },
];

const whole = (n: number) => String(Math.round(n));

export function DashboardPage() {
  const [view, setView] = useState<"day" | "month">("day");
  return (
    <div className="max-w-6xl">
      <div className="mb-5 inline-flex rounded-lg border bg-card p-1" role="tablist">
        {(
          [
            ["day", "Daily sales"],
            ["month", "Monthly profit"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={cn("rounded-md px-4 py-1.5 text-sm", view === key ? "bg-ink font-medium text-white" : "hover:bg-muted")}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "day" ? <DailyReport /> : <MonthlyReport />}
    </div>
  );
}

/** "up 12% on the day before", when there's something to compare with. */
function change(now: number, before: number | undefined) {
  if (!before) return undefined;
  const percent = Math.round(((now - before) / before) * 100);
  return percent === 0 ? "Same as the day before" : `${percent > 0 ? "▲" : "▼"} ${Math.abs(percent)}% on the day before`;
}

const dayText = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", options);

function DailyReport() {
  const { data: setup } = useBootstrap();
  const [date, setDate] = useState(todayIso());
  const [span, setSpan] = useState(14);
  const summary = useApi<Summary>(`/reports/summary?date=${date}`);
  const trend = useApi<ReportTrend>(`/reports/trend?date=${date}&days=${span}`);
  useRealtime((e) => {
    if (e.type === "item.updated") return;
    void summary.reload();
    void trend.reload();
  });
  const data = summary.data;
  const days = trend.data?.days ?? [];
  const before = days.at(-2);
  const periods: Period[] = days.map((d) => ({
    ...d,
    label: dayText(d.day, { day: "numeric", month: "short" }),
    full: dayText(d.day, { weekday: "short", day: "numeric", month: "long" }),
  }));
  const quiet = days.every((d) => d.sales === 0 && d.expenses === 0);
  const gains = days.filter((d) => d.profit > 0).length;
  const losses = days.filter((d) => d.profit < 0).length;
  const net = data ? data.revenue - data.expenses : 0;
  const error = summary.error ?? trend.error;

  return (
    <>
      <PageHeader
        title="Sales report"
        description="Cancelled orders are left out."
        actions={<Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value || todayIso())} className="w-44" />}
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <Tile
            big
            className="col-span-2 lg:row-span-2"
            order={0}
            label={net < 0 ? "Loss" : "Profit"}
            value={net}
            format={headline}
            tone={net < 0 ? "loss" : "profit"}
            icon={net < 0 ? TrendingDown : TrendingUp}
            note={data.revenue === 0 && data.expenses === 0 ? "No sales or spending on this day" : "Sales less the day's expenses"}
          />
          <Tile className="lg:col-span-2" order={1} label="Sales" value={data.revenue} format={headline} tone="sales" icon={Banknote} note={change(data.revenue, before?.sales)} />
          <Tile className="lg:col-span-2" order={2} label="Expenses" value={data.expenses} format={headline} tone="expenses" icon={Wallet} note={change(data.expenses, before?.expenses)} />
          <Tile order={3} label="Orders" value={data.orders} format={whole} tone="orders" icon={ShoppingBag} note={change(data.orders, before?.orders)} />
          <Tile className="lg:col-span-2" order={4} label="Average bill" value={data.orders ? data.revenue / data.orders : null} format={headline} tone="average" icon={ReceiptText} />
          <Tile className="col-span-2 lg:col-span-1" order={5} label="Handover" value={data.avgMinutes} format={(n) => `${Math.round(n)} min`} tone="plain" icon={Clock} note="Order to handover" />
        </div>
      )}

      {trend.data && (
        <>
          <ChartCard
            className="mt-4"
            title="Sales and expenses"
            hint={`The ${span} days up to ${dayText(date, { day: "numeric", month: "long" })}`}
            actions={
              <div className="flex flex-wrap items-center gap-3">
                <Legend items={TREND_LEGEND} />
                <NativeSelect value={span} onChange={(e) => setSpan(Number(e.target.value))} aria-label="How many days">
                  {[7, 14, 30].map((n) => (
                    <NativeSelectOption key={n} value={n}>
                      {n} days
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            }
          >
            {quiet ? <Nothing>No sales or expenses in these days.</Nothing> : <SalesExpenseChart data={periods} />}
          </ChartCard>

          <ChartCard className="mt-4" title="Profit and loss by day" hint={`${gains} ${gains === 1 ? "day" : "days"} in profit, ${losses} at a loss`} actions={<Legend items={PROFIT_LEGEND} />}>
            {quiet ? <Nothing>No sales or expenses in these days.</Nothing> : <ProfitChart data={periods} />}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-muted-foreground">Show these figures as a table</summary>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Day</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead className="text-right">Sales</TableHead>
                    <TableHead className="text-right">Expenses</TableHead>
                    <TableHead className="text-right">Profit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...days].reverse().map((d) => (
                    <TableRow key={d.day}>
                      <TableCell>{dayText(d.day, { day: "numeric", month: "short" })}</TableCell>
                      <TableCell className="tabular text-right">{d.orders}</TableCell>
                      <TableCell className="tabular text-right">{formatMoney(d.sales)}</TableCell>
                      <TableCell className="tabular text-right">{formatMoney(d.expenses)}</TableCell>
                      <TableCell className={cn("tabular text-right font-semibold", d.profit < 0 ? "text-chili" : "text-basil")}>{signed(d.profit)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </details>
          </ChartCard>
        </>
      )}

      {data && trend.data && (
        // Keyed by day, so the bars grow again when another day is chosen.
        <div key={date} className="mt-4 grid gap-4 lg:grid-cols-2">
          <ChartCard title="Sales by hour" hint="When the money came in">
            <HourChart hours={trend.data.hours} />
          </ChartCard>
          <ChartCard title="How it was paid and ordered">
            <SplitBar parts={data.byPayment.map((p) => ({ ...PAYMENT[p.mode ?? "none"]!, amount: p.revenue }))} />
            {data.byType.length > 0 && (
              <div className="mt-5 border-t pt-4">
                <SplitBar
                  parts={data.byType.map((t) => ({
                    name: ORDER_TYPE_LABEL[t.type],
                    amount: t.revenue,
                    color: t.type === "dine_in" ? CHART.sales : CHART.expenses,
                    note: `${t.orders} ${t.orders === 1 ? "order" : "orders"}`,
                  }))}
                />
              </div>
            )}
          </ChartCard>
          <ChartCard title="Best sellers" hint="By how many were sold">
            {data.topItems.length === 0 ? (
              <Nothing>No orders on this day.</Nothing>
            ) : (
              <RankBars rows={data.topItems.map((i) => ({ key: i.name, name: i.name, amount: i.qty, value: `× ${i.qty}`, note: formatMoney(i.revenue), color: CHART.sales }))} />
            )}
          </ChartCard>
          <ChartCard title="By category" hint="Foods sold and how long they took">
            {data.byCategory.length === 0 ? (
              <Nothing>No orders on this day.</Nothing>
            ) : (
              <RankBars
                rows={[...data.byCategory]
                  .sort((a, b) => b.qty - a.qty)
                  .map((s) => {
                    const category = setup?.categories.find((c) => c.id === s.categoryId);
                    return {
                      key: String(s.categoryId),
                      name: category?.name ?? "No category",
                      amount: s.qty,
                      value: `${s.qty} sold`,
                      note: s.avgCookMinutes == null ? undefined : `${s.avgCookMinutes} min to cook`,
                      color: category?.color ?? CHART.other,
                    };
                  })}
              />
            )}
          </ChartCard>
        </div>
      )}
    </>
  );
}

/** Profit month by month: sales less every expense, paid salaries included. */
function MonthlyReport() {
  const { data: setup } = useBootstrap();
  const [months, setMonths] = useState(6);
  const { data, error, reload } = useApi<MonthlyProfit[]>(`/reports/monthly?months=${months}`);
  useRealtime((e) => e.type !== "item.updated" && void reload());
  const now = data?.[0];
  const periods: Period[] = [...(data ?? [])].reverse().map((m) => ({
    label: new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
    full: monthLabel(m.month),
    sales: m.sales,
    expenses: m.expenses,
    profit: m.profit,
  }));
  const quiet = periods.every((p) => p.sales === 0 && p.expenses === 0);

  return (
    <>
      <PageHeader
        title="Monthly profit"
        description="Sales less every expense, including salaries you've marked as paid."
        actions={
          <NativeSelect value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="How many months">
            {[3, 6, 12].map((n) => (
              <NativeSelectOption key={n} value={n}>
                Last {n} months
              </NativeSelectOption>
            ))}
          </NativeSelect>
        }
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      {now && (
        <>
          <h2 className="mb-2 text-lg font-semibold">{monthLabel(now.month)} so far</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Tile
              big
              className="col-span-2 lg:row-span-2"
              order={0}
              label={now.profit < 0 ? "Loss" : "Profit"}
              value={now.profit}
              format={headline}
              tone={now.profit < 0 ? "loss" : "profit"}
              icon={now.profit < 0 ? TrendingDown : TrendingUp}
              note={now.profit < 0 ? "Spending is more than sales" : now.sales > 0 ? `${Math.round((now.profit / now.sales) * 100)}% of sales kept` : "No sales yet this month"}
            />
            <Tile className="lg:col-span-2" order={1} label="Sales" value={now.sales} format={headline} tone="sales" icon={Banknote} note={`${now.orders} ${now.orders === 1 ? "order" : "orders"}`} />
            <Tile className="lg:col-span-2" order={2} label="Expenses" value={now.expenses} format={headline} tone="expenses" icon={Wallet} />
            <Tile order={3} label="Salaries paid" value={now.salariesPaid} format={headline} tone="orders" icon={HandCoins} />
            <Tile order={4} label="Still to pay" value={now.salariesPending} format={headline} tone="plain" icon={Hourglass} note="Salaries" />
            <Tile
              className="col-span-2"
              order={5}
              label="After all salaries"
              value={now.profitAfterPending}
              format={headline}
              tone={now.profitAfterPending < 0 ? "loss" : "profit"}
              icon={now.profitAfterPending < 0 ? TrendingDown : TrendingUp}
              note={now.profitAfterPending < 0 ? "Loss once everyone is paid" : "Profit once everyone is paid"}
            />
          </div>
        </>
      )}

      {data && (
        <div key={months} className="mt-4 grid gap-4 lg:grid-cols-2">
          <ChartCard title="Sales and expenses" actions={<Legend items={TREND_LEGEND} />}>
            {quiet ? <Nothing>No sales or expenses yet.</Nothing> : <SalesExpenseChart data={periods} />}
          </ChartCard>
          <ChartCard title="Profit and loss" actions={<Legend items={PROFIT_LEGEND} />}>
            {quiet ? <Nothing>No sales or expenses yet.</Nothing> : <ProfitChart data={periods} />}
          </ChartCard>
          {now && setup?.features.expenses && <Spending month={now.month} />}
        </div>
      )}

      {data && (
        <div className="mt-4 rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Orders</TableHead>
                <TableHead className="text-right">Sales</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">of which salaries</TableHead>
                <TableHead className="text-right">Profit</TableHead>
                <TableHead className="text-right">Unpaid salaries</TableHead>
                <TableHead className="text-right">Profit after them</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((m) => (
                <TableRow key={m.month}>
                  <TableCell className="font-medium">{monthLabel(m.month)}</TableCell>
                  <TableCell className="tabular text-right">{m.orders}</TableCell>
                  <TableCell className="tabular text-right">{formatMoney(m.sales)}</TableCell>
                  <TableCell className="tabular text-right">{formatMoney(m.expenses)}</TableCell>
                  <TableCell className="tabular text-right text-muted-foreground">{formatMoney(m.salariesPaid)}</TableCell>
                  <TableCell className={cn("tabular text-right font-semibold", m.profit < 0 ? "text-chili" : "text-basil")}>{signed(m.profit)}</TableCell>
                  <TableCell className="tabular text-right text-muted-foreground">{formatMoney(m.salariesPending)}</TableCell>
                  <TableCell className={cn("tabular text-right", m.profitAfterPending < 0 && "text-chili")}>{signed(m.profitAfterPending)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

/** Where this month's money went, tag by tag, in each tag's own colour. */
function Spending({ month }: { month: string }) {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = String(new Date(year, number, 0).getDate()).padStart(2, "0");
  const { data, error, reload } = useApi<ExpenseSummary>(`/expenses/summary?from=${month}-01&to=${month}-${last}`);
  const tags = useApi<ExpenseTag[]>("/expense-tags");
  useRealtime((e) => e.type !== "item.updated" && void reload());
  return (
    <ChartCard className="lg:col-span-2" title="Where the money went" hint={`Expenses in ${monthLabel(month)}, largest first`}>
      {error && <ErrorNote>{error}</ErrorNote>}
      {data &&
        (data.byTag.length === 0 ? (
          <Nothing>No expenses this month.</Nothing>
        ) : (
          <RankBars
            rows={data.byTag.map((t) => {
              const tag = tags.data?.find((x) => x.id === t.tagId);
              return { key: String(t.tagId), name: tag?.name ?? "No tag", amount: t.total, value: formatMoney(t.total), note: `${t.count} ${t.count === 1 ? "entry" : "entries"}`, color: tag?.color ?? CHART.other };
            })}
          />
        ))}
    </ChartCard>
  );
}
