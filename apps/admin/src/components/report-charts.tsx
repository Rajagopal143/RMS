/**
 * The pieces of the sales report: coloured figure tiles that count up, and animated charts.
 * Series colours are a colour-blind-checked pair; profit and loss also differ by which side of zero
 * they fall on, so they never rely on green and red alone.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from "recharts";
import { type LucideIcon } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { formatMoney } from "@workspace/shared";

export const CHART = { sales: "#257de0", expenses: "#f47230", profit: "#2f7d4e", loss: "#c8352b", cash: "#00b894", upi: "#6a4ce2", card: "#f2a600", other: "#9aa0a6" };

const stillPlease = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const signed = (paise: number) => `${paise < 0 ? "−" : ""}${formatMoney(Math.abs(Math.round(paise)))}`;

const wholeRupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
/** For the headline tiles: no paise, and grouped the Indian way. Tables and tooltips keep the exact figure. */
export const headline = (paise: number) => `${paise <= -50 ? "−" : ""}${wholeRupees.format(Math.abs(paise) / 100)}`;

/** Axis figures, short: ₹850, ₹12k, ₹1.4L. */
function short(paise: number) {
  const rupees = Math.abs(paise) / 100;
  const text = rupees >= 100_000 ? `${+(rupees / 100_000).toFixed(1)}L` : rupees >= 1000 ? `${+(rupees / 1000).toFixed(1)}k` : String(Math.round(rupees));
  return `${paise < 0 ? "−" : ""}₹${text}`;
}

/** Runs a figure up (or down) to its new value. */
function useCountUp(target: number, ms = 900) {
  const [value, setValue] = useState(() => (stillPlease() ? target : 0));
  const shown = useRef(value);
  useEffect(() => {
    const from = shown.current;
    const start = performance.now();
    const set = (v: number) => {
      shown.current = v;
      setValue(v);
    };
    if (stillPlease()) {
      set(target);
      return;
    }
    let frame = requestAnimationFrame(function step(now) {
      const done = Math.min(1, Math.max(0, (now - start) / ms));
      set(from + (target - from) * (1 - (1 - done) ** 3));
      if (done < 1) frame = requestAnimationFrame(step);
    });
    // Frames stop in a hidden window: the figure must still end up right.
    const settle = setTimeout(() => set(target), ms + 100);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [target, ms]);
  return value;
}

const TONES = {
  sales: "bg-[#1b61b8]",
  expenses: "bg-[#ad4a12]",
  profit: "bg-[#276b43]",
  loss: "bg-[#b52f25]",
  orders: "bg-[#5438c4]",
  average: "bg-[#00705b]",
  plain: "bg-ink",
};

/** One headline figure on its own colour. */
export function Tile({
  label,
  value,
  format,
  note,
  tone,
  icon: Icon,
  order,
  big,
  className,
}: {
  label: string;
  value: number | null;
  format: (n: number) => string;
  note?: ReactNode;
  tone: keyof typeof TONES;
  icon: LucideIcon;
  /** Position in the row, for arriving one after another. */
  order: number;
  big?: boolean;
  className?: string;
}) {
  const shown = useCountUp(value ?? 0);
  return (
    <div className={cn("rise @container relative flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-xl p-4 text-white", TONES[tone], big && "p-5", className)} style={{ animationDelay: `${order * 60}ms` }}>
      <Icon aria-hidden className={cn("absolute -bottom-3 -right-3 opacity-15", big ? "size-36" : "size-20")} />
      <p className="flex items-center gap-2 text-sm font-medium text-white/90">
        <Icon aria-hidden className="size-4" /> {label}
      </p>
      <div className="relative">
        {/* Sized to the tile, so a long amount shrinks instead of breaking in two. */}
        <p className={cn("tabular whitespace-nowrap font-semibold leading-tight", big ? "text-[length:clamp(1.75rem,13cqi,3rem)]" : "text-[length:clamp(1.05rem,13cqi,1.5rem)]")}>{value === null ? "—" : format(shown)}</p>
        {note && <p className="mt-1 text-[13px] text-white/90">{note}</p>}
      </div>
    </div>
  );
}

export function ChartCard({ title, hint, actions, children, className }: { title: string; hint?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rise min-w-0 rounded-xl border bg-card p-4", className)} style={{ animationDelay: "200ms" }}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm" style={{ background: i.color }} />
          {i.name}
        </li>
      ))}
    </ul>
  );
}

export const Nothing = ({ children }: { children: ReactNode }) => <p className="grid h-40 place-items-center text-center text-sm text-muted-foreground">{children}</p>;

export interface Period {
  /** Short, for under the bars. */
  label: string;
  /** In full, for the tooltip. */
  full: string;
  sales: number;
  expenses: number;
  profit: number;
}

function PeriodTip({ active, payload }: TooltipProps<number, string>) {
  const p = payload?.[0]?.payload as Period | undefined;
  if (!active || !p) return null;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-sm shadow-md">
      <p className="mb-1 font-medium">{p.full}</p>
      {(
        [
          ["Sales", p.sales, CHART.sales],
          ["Expenses", p.expenses, CHART.expenses],
          [p.profit < 0 ? "Loss" : "Profit", p.profit, p.profit < 0 ? CHART.loss : CHART.profit],
        ] as const
      ).map(([name, amount, color]) => (
        <p key={name} className="flex items-center gap-2">
          <span aria-hidden className="size-2.5 rounded-sm" style={{ background: color }} />
          <span className="flex-1">{name}</span>
          <span className="tabular pl-4">{signed(amount)}</span>
        </p>
      ))}
    </div>
  );
}

const AXIS = { tickLine: false, axisLine: false, tick: { fill: "var(--muted-foreground)", fontSize: 12 } };

export function SalesExpenseChart({ data }: { data: Period[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} barGap={2} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" {...AXIS} minTickGap={4} />
        <YAxis {...AXIS} tickFormatter={short} width={52} />
        <Tooltip content={<PeriodTip />} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="sales" name="Sales" fill={CHART.sales} radius={[4, 4, 0, 0]} maxBarSize={24} animationDuration={900} />
        <Bar dataKey="expenses" name="Expenses" fill={CHART.expenses} radius={[4, 4, 0, 0]} maxBarSize={24} animationDuration={900} animationBegin={150} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** What was left: profit rises above the zero line, loss hangs below it. */
export function ProfitChart({ data }: { data: Period[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" {...AXIS} minTickGap={4} />
        <YAxis {...AXIS} tickFormatter={short} width={52} />
        <Tooltip content={<PeriodTip />} cursor={{ fill: "var(--muted)" }} />
        <ReferenceLine y={0} stroke="var(--foreground)" strokeOpacity={0.4} />
        <Bar dataKey="profit" name="Profit or loss" radius={[4, 4, 0, 0]} maxBarSize={24} animationDuration={900}>
          {data.map((p) => (
            <Cell key={p.full} fill={p.profit < 0 ? CHART.loss : CHART.profit} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

const hourName = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

export function HourChart({ hours }: { hours: { hour: number; orders: number; sales: number }[] }) {
  const busy = hours.filter((h) => h.orders > 0);
  if (busy.length === 0) return <Nothing>No sales on this day.</Nothing>;
  // Only the hours around the business done, with a little air either side.
  const from = Math.max(0, busy[0]!.hour - 1);
  const to = Math.min(23, busy.at(-1)!.hour + 1);
  const data = hours.slice(from, to + 1).map((h) => ({ ...h, label: hourName(h.hour) }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" {...AXIS} minTickGap={4} />
        <YAxis {...AXIS} tickFormatter={short} width={52} />
        <Tooltip
          cursor={{ fill: "var(--muted)" }}
          content={({ active, payload }) => {
            const h = payload?.[0]?.payload as (typeof data)[number] | undefined;
            return active && h ? (
              <div className="rounded-lg border bg-card px-3 py-2 text-sm shadow-md">
                <p className="font-medium">From {h.label}</p>
                <p className="tabular">
                  {formatMoney(h.sales)} · {h.orders} {h.orders === 1 ? "order" : "orders"}
                </p>
              </div>
            ) : null;
          }}
        />
        <Bar dataKey="sales" fill={CHART.sales} radius={[4, 4, 0, 0]} maxBarSize={24} animationDuration={900} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Largest first, each with a bar that grows to its share of the largest. */
export function RankBars({ rows }: { rows: { key: string; name: string; amount: number; value: string; note?: string; color: string }[] }) {
  const most = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={r.key}>
          <div className="flex items-baseline gap-3 text-sm">
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            {r.note && <span className="text-muted-foreground">{r.note}</span>}
            <span className="tabular font-medium">{r.value}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-r bg-muted">
            <div className="grow-across h-full rounded-r" style={{ width: `${Math.max(2, (r.amount / most) * 100)}%`, background: r.color, animationDelay: `${i * 60}ms` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One whole, cut into its parts. */
export function SplitBar({ parts }: { parts: { name: string; amount: number; color: string; note?: string }[] }) {
  const whole = parts.reduce((s, p) => s + p.amount, 0);
  if (whole === 0) return <p className="text-sm text-muted-foreground">Nothing to show for this day.</p>;
  return (
    <>
      <div className="grow-across flex h-6 gap-0.5 overflow-hidden rounded">
        {parts.map((p) => (
          <div key={p.name} title={`${p.name}: ${formatMoney(p.amount)}`} style={{ flexGrow: p.amount, flexBasis: 0, background: p.color }} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1">
              {p.name}
              {p.note && <span className="text-muted-foreground"> · {p.note}</span>}
            </span>
            <span className="tabular text-muted-foreground">{Math.round((p.amount / whole) * 100)}%</span>
            <span className="tabular w-24 text-right">{formatMoney(p.amount)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
