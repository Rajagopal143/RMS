import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import { formatMoney } from "@workspace/shared";
import { todayIso, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { ErrorNote, PageHeader } from "../components/bits";
import { switchShop } from "../components/app-shell";

interface ShopRow {
  id: number;
  name: string;
  orders: number;
  sales: number;
  expenses: number;
  profit: number;
}

const SALES = "#257de0";
const SPENT = "#f47230";
const GAIN = "#2f7d4e";
const LOSS = "#c8352b";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Quick ranges: today, this month and last month. */
function ranges() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  return [
    { label: "Today", from: todayIso(), to: todayIso() },
    { label: "This month", from: iso(monthStart), to: todayIso() },
    { label: "Last month", from: iso(lastStart), to: iso(lastEnd) },
  ];
}

/** Every shop the owner runs, side by side: orders, sales, spending (salaries paid included) and profit. */
export function ShopsPage() {
  const { user } = useSession();
  const quick = ranges();
  const [range, setRange] = useState({ from: quick[1]!.from, to: quick[1]!.to });
  const { data, error } = useApi<{ shops: ShopRow[] }>(range.from && range.to ? `/reports/shops?from=${range.from}&to=${range.to}` : null);
  const shops = data?.shops ?? [];
  const total = shops.reduce((t, s) => ({ orders: t.orders + s.orders, sales: t.sales + s.sales, expenses: t.expenses + s.expenses, profit: t.profit + s.profit }), {
    orders: 0,
    sales: 0,
    expenses: 0,
    profit: 0,
  });
  const scale = Math.max(1, ...shops.map((s) => Math.max(s.sales, s.expenses)));

  return (
    <div className="max-w-5xl">
      <PageHeader title="All shops" description="Each of your shops side by side. Spending includes salaries paid. Pick a shop's name to work in it." />

      <div className="mb-5 flex flex-wrap items-end gap-2">
        {quick.map((q) => (
          <button
            key={q.label}
            onClick={() => setRange({ from: q.from, to: q.to })}
            className={cn("rounded-full border px-3.5 py-1.5 text-sm", range.from === q.from && range.to === q.to ? "border-ink bg-ink text-white" : "bg-card hover:border-ink/40")}
          >
            {q.label}
          </button>
        ))}
        <label className="ml-2 flex items-center gap-1.5 text-sm">
          From
          <Input type="date" className="h-8 w-40" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          To
          <Input type="date" className="h-8 w-40" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        </label>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Total label="Sales" value={formatMoney(total.sales)} color={SALES} />
        <Total label="Spending" value={formatMoney(total.expenses)} color={SPENT} />
        <Total label={total.profit < 0 ? "Loss" : "Profit"} value={formatMoney(Math.abs(total.profit))} color={total.profit < 0 ? LOSS : GAIN} />
        <Total label="Orders" value={String(total.orders)} color="#14161a" />
      </div>

      <div className="mb-2 flex gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: SALES }} /> Sales
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: SPENT }} /> Spending
        </span>
      </div>

      <div className="space-y-3">
        {!data && !error && <p className="text-muted-foreground">Loading…</p>}
        {shops.map((s) => {
          const here = s.id === user?.restaurantId;
          return (
            <article key={s.id} className={cn("rounded-lg border bg-card p-4", here && "border-ink")}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="text-lg font-semibold">{s.name}</h2>
                {here && <span className="rounded-full bg-ink px-2 text-[11px] font-semibold leading-5 text-white">You're here</span>}
                <span className="tabular text-sm text-muted-foreground">{s.orders} orders</span>
                <span className="tabular ml-auto text-lg font-bold" style={{ color: s.profit < 0 ? LOSS : GAIN }}>
                  {s.profit < 0 ? "Loss " : "Profit "}
                  {formatMoney(Math.abs(s.profit))}
                </span>
              </div>
              <div className="mt-3 space-y-1.5">
                <Bar label="Sales" value={s.sales} scale={scale} color={SALES} />
                <Bar label="Spending" value={s.expenses} scale={scale} color={SPENT} />
              </div>
              {!here && (
                <Button size="sm" variant="outline" className="mt-3" onClick={() => void switchShop(s.id)}>
                  Work in {s.name} <ArrowRight />
                </Button>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function Total({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-lg border bg-card p-3" style={{ boxShadow: `inset 0 3px 0 ${color}` }}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="tabular mt-1 truncate text-xl font-bold">{value}</p>
    </div>
  );
}

function Bar({ label, value, scale, color }: { label: string; value: number; scale: number; color: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
      <div className="h-3 flex-1 rounded-sm bg-muted">
        <div className="h-3 rounded-sm" style={{ width: `${(value / scale) * 100}%`, background: color, minWidth: value > 0 ? 4 : 0 }} />
      </div>
      <span className="tabular w-28 shrink-0 text-right">{formatMoney(value)}</span>
    </div>
  );
}
