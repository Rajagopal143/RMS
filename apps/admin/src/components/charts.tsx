import { useState, type ReactNode } from "react";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartNoAxesColumn, Table2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { useReducedMotion } from "@workspace/ui/components/motion";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";

/** This period is royal blue; the one before is a quiet slate, so it reads as background. */
const NOW = "#2350e0";
const BEFORE = "#8a96b3";
const axis = { tickLine: false, axisLine: false, tick: { fill: "var(--muted-foreground)", fontSize: 12 } } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--border)" />;

export function Panel({ title, note, action, children, className }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("panel flex h-full flex-col p-4 sm:p-5", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {note && <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A panel whose chart can be switched to the same numbers in a table. */
export function ChartPanel({ columns, rows, children, ...panel }: { title: string; note?: ReactNode; columns: string[]; rows: (string | number)[][]; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel
      {...panel}
      action={
        <Button variant="ghost" size="icon-sm" onClick={() => setAsTable(!asTable)} aria-label={asTable ? `Show ${panel.title} as a chart` : `Show ${panel.title} as a table`} title={asTable ? "Show chart" : "Show table"}>
          {asTable ? <ChartNoAxesColumn /> : <Table2 />}
        </Button>
      }
    >
      {asTable ? (
        <div className="scroll-thin -mx-2 h-64 overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((c, i) => (
                  <TableHead key={c} className={i ? "text-right" : ""}>
                    {c}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r[0]}>
                  {r.map((cell, i) => (
                    <TableCell key={i} className={cn("tabular py-2", i && "text-right")}>
                      {cell}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        children
      )}
    </Panel>
  );
}

function Tip({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-36 rounded-xl border bg-card px-3 py-2.5 text-sm shadow-float">
      <p className="mb-1.5 text-xs text-muted-foreground">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2">
          {r.color && <span className="h-0.5 w-3 rounded-full" style={{ background: r.color }} />}
          <span className="font-semibold tabular">{r.value}</span>
          <span className="text-xs text-muted-foreground">{r.label}</span>
        </p>
      ))}
    </div>
  );
}

/** Stands in for a chart whose every value is zero, instead of an axis of repeated zeros. */
function NothingYet({ children }: { children: ReactNode }) {
  return <p className="grid h-64 place-items-center text-sm text-muted-foreground">{children}</p>;
}

export interface TrendPoint {
  label: string;
  /** null for time that hasn't happened yet. */
  value: number | null;
  previous: number | null;
  orders: number;
}

export function TrendChart({ points, format, axisFormat, currentName, previousName }: { points: TrendPoint[]; format: (n: number) => string; axisFormat: (n: number) => string; currentName: string; previousName: string }) {
  const still = useReducedMotion() ?? false;
  if (points.every((p) => !p.value && !p.previous)) return <NothingYet>No sales in either period yet.</NothingYet>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full" style={{ background: NOW }} /> {currentName}
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full" style={{ background: BEFORE }} /> {previousName}
        </span>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="trend-wash" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={NOW} stopOpacity={0.18} />
                <stop offset="100%" stopColor={NOW} stopOpacity={0} />
              </linearGradient>
            </defs>
            {grid}
            <XAxis dataKey="label" {...axis} minTickGap={28} tickMargin={8} />
            <YAxis {...axis} width={52} tickFormatter={axisFormat} />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as TrendPoint | undefined;
                if (!active || !p) return null;
                return (
                  <Tip
                    title={p.label}
                    rows={[
                      ...(p.value === null ? [] : [{ label: `${currentName} · ${p.orders} ${p.orders === 1 ? "order" : "orders"}`, value: format(p.value), color: NOW }]),
                      ...(p.previous === null ? [] : [{ label: previousName, value: format(p.previous), color: BEFORE }]),
                    ]}
                  />
                );
              }}
            />
            <Line dataKey="previous" type="monotone" stroke={BEFORE} strokeWidth={2} strokeLinecap="round" dot={false} activeDot={{ r: 4, fill: BEFORE, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={!still} animationDuration={700} />
            <Area dataKey="value" type="monotone" stroke={NOW} strokeWidth={2} strokeLinecap="round" fill="url(#trend-wash)" dot={points.length === 1} activeDot={{ r: 5, fill: NOW, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={!still} animationDuration={700} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export interface ColumnPoint {
  label: string;
  title: string;
  value: number;
  detail?: string;
}

export function ColumnsChart({ points, format, axisFormat, unit, wholeNumbers }: { points: ColumnPoint[]; format: (n: number) => string; axisFormat: (n: number) => string; unit: string; wholeNumbers?: boolean }) {
  const still = useReducedMotion() ?? false;
  if (points.every((p) => !p.value)) return <NothingYet>Nothing to show yet.</NothingYet>;
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="label" {...axis} minTickGap={8} tickMargin={8} />
          <YAxis {...axis} width={wholeNumbers ? 32 : 52} tickFormatter={axisFormat} allowDecimals={!wholeNumbers} />
          <Tooltip
            cursor={{ fill: "var(--accent)" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as ColumnPoint | undefined;
              if (!active || !p) return null;
              return <Tip title={p.title} rows={[{ label: unit, value: format(p.value) }, ...(p.detail ? [{ label: "", value: p.detail }] : [])]} />;
            }}
          />
          <Bar dataKey="value" fill={NOW} radius={[4, 4, 0, 0]} maxBarSize={24} activeBar={{ fill: "#1b3fb8" }} isAnimationActive={!still} animationDuration={600} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked amounts. Every value is printed, so it needs no separate table. */
export function BarList({ rows }: { rows: { key: string; label: ReactNode; value: number; text: string; detail?: string }[] }) {
  const most = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1.5 flex items-baseline gap-3 text-sm">
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            {r.detail && <span className="text-xs text-muted-foreground tabular">{r.detail}</span>}
            <span className="font-semibold tabular">{r.text}</span>
          </div>
          <div className="h-1.5 rounded-full bg-royal-soft">
            <div className="h-full min-w-1 rounded-full bg-royal transition-[width] duration-500 ease-out-soft" style={{ width: `${(r.value / most) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
