import type { ComponentProps, ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, CircleAlert, Info, Minus, RotateCw, Search, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { CountUp, motion } from "@workspace/ui/components/motion";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";
import { STATUS } from "../lib/status";
import type { OrderStatus } from "@workspace/shared";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="text-2xl font-bold sm:text-[1.75rem] sm:leading-9">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:flex-1">{actions}</div>}
    </header>
  );
}

export function FormField({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-pretty text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function EmptyState({ title, icon: Icon, children, action }: { title: string; icon?: LucideIcon; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel px-6 py-14 text-center">
      {Icon && (
        <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-royal-soft to-teal-soft text-royal">
          <Icon className="size-6" />
        </span>
      )}
      <p className="font-display text-lg font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-pretty text-muted-foreground">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorNote({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="mb-4 flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger-ink">
      <CircleAlert className="size-4 shrink-0" />
      <span className="flex-1">{children}</span>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCw /> Try again
        </Button>
      )}
    </div>
  );
}

const NOTICE = {
  info: { cls: "border-royal/15 bg-royal-soft text-foreground", icon: Info, iconCls: "text-royal" },
  warning: { cls: "border-warning/30 bg-warning-soft text-foreground", icon: TriangleAlert, iconCls: "text-warning-ink" },
  danger: { cls: "border-danger/20 bg-danger-soft text-danger-ink", icon: CircleAlert, iconCls: "text-danger" },
} as const;

export function Notice({ tone = "info", children, className }: { tone?: keyof typeof NOTICE; children: ReactNode; className?: string }) {
  const { cls, icon: Icon, iconCls } = NOTICE[tone];
  return (
    <div className={cn("mb-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm", cls, className)}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconCls)} />
      <div className="min-w-0 flex-1 text-pretty">{children}</div>
    </div>
  );
}

export function ColorDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} style={{ background: color }} />;
}

export function Pill({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", className)}>{children}</span>;
}

export const StatusPill = ({ status }: { status: OrderStatus }) => <Pill className={STATUS[status].cls}>{STATUS[status].label}</Pill>;

export function LiveDot({ live }: { live: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <span className="relative grid size-2 place-items-center">
        {live && <span className="live-ping absolute inset-0 rounded-full bg-success/60" />}
        <span className={cn("size-2 rounded-full", live ? "bg-success" : "bg-danger")} />
      </span>
      {live ? "Live" : "Reconnecting…"}
    </span>
  );
}

/** A choice that can be on or off: filters, categories, tags. */
export function Chip({ on, className, ...props }: ComponentProps<"button"> & { on: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1 text-sm whitespace-nowrap transition-colors sm:min-h-8",
        on ? "border-navy bg-navy font-semibold text-white" : "border-border bg-card hover:border-royal/40 hover:bg-royal-soft/60",
        className,
      )}
      {...props}
    />
  );
}

/** One of a few options, with an indicator that slides between them. `id` must be unique on the page. */
export function Segmented<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  className,
}: {
  id: string;
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-mist p-1", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cn("relative min-h-9 rounded-lg px-3 text-sm whitespace-nowrap transition-colors sm:min-h-8", on ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {on && <motion.span layoutId={`segment-${id}`} transition={{ type: "spring", stiffness: 480, damping: 38 }} className="absolute inset-0 rounded-lg bg-card shadow-card" />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Press "/" anywhere to jump to the page's search box. */
export function SearchInput({ className, ...props }: ComponentProps<typeof Input>) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" data-page-search aria-label={props.placeholder} className="pl-9" {...props} />
    </div>
  );
}

/** Change against an earlier period. `goodWhen` says which direction is good news. */
export function Delta({ now, before, goodWhen = "up", onDark }: { now: number; before: number; goodWhen?: "up" | "down"; onDark?: boolean }) {
  const quiet = onDark ? "text-white/70" : "text-muted-foreground";
  if (before === 0) return <span className={cn("text-xs", quiet)}>{now === 0 ? "No change" : "Nothing to compare"}</span>;
  const change = ((now - before) / Math.abs(before)) * 100;
  const flat = Math.abs(change) < 0.5;
  const good = change > 0 === (goodWhen === "up");
  const Icon = flat ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  const tone = flat ? quiet : onDark ? (good ? "text-teal-bright" : "text-[#ffb4b9]") : good ? "text-success-ink" : "text-danger-ink";
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold", tone)}>
      <Icon className="size-3.5" aria-hidden />
      {flat ? "No change" : `${change > 0 ? "+" : "−"}${Math.abs(change) >= 1000 ? "999" : Math.abs(change).toFixed(Math.abs(change) < 10 ? 1 : 0)}%`}
    </span>
  );
}

export function StatCard({
  label,
  value,
  format,
  icon: Icon,
  footer,
  tone = "glass",
}: {
  label: string;
  /** null shows a dash: there is nothing to measure yet. */
  value: number | null;
  format?: (n: number) => string;
  icon: LucideIcon;
  footer?: ReactNode;
  tone?: "glass" | "navy" | "warning";
}) {
  const navy = tone === "navy";
  return (
    <div className={cn("h-full p-4 sm:p-5", navy ? "navy-ground rounded-2xl text-white shadow-lift" : "glass-card")}>
      <div className="flex items-center justify-between gap-2">
        <p className={cn("text-sm font-medium", navy ? "text-white/75" : "text-muted-foreground")}>{label}</p>
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", navy ? "bg-white/10 text-teal-bright" : tone === "warning" ? "bg-warning-soft text-warning-ink" : "bg-royal-soft text-royal")}>
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="mt-2 text-[1.625rem] leading-8 font-bold tracking-tight sm:text-3xl sm:leading-9">
        {value === null ? "—" : <CountUp value={value} format={format} />}
      </p>
      {footer && <div className={cn("mt-1.5 flex min-h-5 flex-wrap items-center gap-x-2 text-xs", navy ? "text-white/70" : "text-muted-foreground")}>{footer}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="panel divide-y" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-4">
          <Skeleton className="h-4 flex-1" style={{ maxWidth: `${50 - (i % 3) * 9}%` }} />
          <Skeleton className="ml-auto h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 8, className = "h-32" }: { count?: number; className?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn("rounded-2xl", className)} />
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="mb-2 h-8 w-48" />
      <Skeleton className="mb-7 h-4 w-80 max-w-full" />
      <CardsSkeleton count={4} />
      <Skeleton className="mt-6 h-72 rounded-2xl" />
    </div>
  );
}
