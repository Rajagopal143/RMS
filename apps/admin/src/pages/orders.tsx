import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpDown, Check, ChefHat, ChevronLeft, ChevronRight, CircleX, Clock3, Download, Flame, MapPin, PackageCheck, Phone, Printer, ReceiptText, SearchX, Utensils, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { AnimatePresence, motion } from "@workspace/ui/components/motion";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@workspace/ui/components/sheet";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import { api, money, ORDER_TYPE_LABEL, ORDER_TYPES, type Order, type OrderItem, type OrderStatus, type OrderType } from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { ago, clock, dayLabel, shiftDay, todayIso, useApi, useNow, usePersisted, useRealtime, useUrlAction } from "../lib/hooks";
import { confirmAction } from "../lib/confirm";
import { downloadCsv } from "../lib/csv";
import { printOrder } from "../lib/print";
import { Chip, ColorDot, EmptyState, ErrorNote, LiveDot, PageHeader, Pill, SearchInput, Segmented, StatusPill, TableSkeleton } from "../components/bits";
import { statusLabel } from "../lib/status";

/** One lane per stage an order passes through. */
const LANES: { statuses: OrderStatus[]; title: string; hint: string; icon: LucideIcon; bar: string; mark: string }[] = [
  { statuses: ["placed"], title: "In queue", hint: "Nobody has started cooking yet", icon: Clock3, bar: "bg-[#8a96b3]", mark: "bg-mist text-foreground" },
  { statuses: ["cooking"], title: "Cooking", hint: "At least one food is on the stove", icon: Flame, bar: "bg-warning", mark: "bg-warning-soft text-warning-ink" },
  { statuses: ["packing", "serving", "served"], title: "Ready", hint: "To pack, to serve, or waiting for the bill", icon: PackageCheck, bar: "bg-success", mark: "bg-success-soft text-success-ink" },
  { statuses: ["completed"], title: "Completed today", hint: "Handed over or paid", icon: Check, bar: "bg-navy", mark: "bg-navy text-white" },
];

const HISTORY_LIMIT = 200;
const itemCount = (o: Order) => o.items.reduce((n, i) => n + i.qty, 0);
const place = (o: Order) => (o.tableNo ? `Table ${o.tableNo}` : ORDER_TYPE_LABEL[o.type]);
const isOpen = (o: Order) => o.status !== "completed" && o.status !== "cancelled";

export function OrdersPage() {
  const { data: setup } = useBootstrap();
  const [view, setView] = usePersisted<"live" | "history">("orders.view", "live", (v) => v === "live" || v === "history");
  const [openId, setOpenId] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const live = useRealtime(() => setVersion((v) => v + 1));
  useUrlAction("order", (id) => setOpenId(Number(id) || null));

  async function reprint(order: Order, what: { kot: boolean; bill: boolean }) {
    const results = await printOrder(order, setup!, what);
    if (results.length === 0) toast.info("No printer is set up for this");
    for (const r of results) {
      if (r.ok) toast.success(`Printed ${r.label}`);
      else toast.error(`${r.label}: ${r.error}`);
    }
  }

  async function cancel(order: Order) {
    const ok = await confirmAction({
      title: `Cancel order #${order.orderNo}?`,
      description: "The kitchen will stop cooking it. This can't be undone.",
      confirmLabel: "Cancel order",
      cancelLabel: "Keep order",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`/orders/${order.id}/cancel`, { method: "POST" });
      toast.success(`Order #${order.orderNo} cancelled`);
      setVersion((v) => v + 1);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handOver(order: Order) {
    try {
      await api(`/packing/orders/${order.id}/complete`, { method: "POST" });
      toast.success(`Order #${order.orderNo} handed over`);
      setVersion((v) => v + 1);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const actions: Actions = { reprint, cancel, handOver };

  return (
    <div>
      <PageHeader
        title="Orders"
        description={view === "live" ? "Open orders moving through the kitchen, and what was completed today." : "Every order for one day. Open one to see its details or print it again."}
        actions={
          <>
            <span className="md:hidden">
              <LiveDot live={live} />
            </span>
            <Segmented
              id="orders-view"
              label="View"
              className="w-52 max-sm:w-full"
              value={view}
              onChange={setView}
              options={[
                { value: "live", label: "Live" },
                { value: "history", label: "History" },
              ]}
            />
          </>
        }
      />
      {view === "live" ? <Board key="live" version={version} actions={actions} onOpen={setOpenId} /> : <History key="history" version={version} onOpen={setOpenId} />}
      <OrderSheet id={openId} version={version} actions={actions} onClose={() => setOpenId(null)} />
    </div>
  );
}

interface Actions {
  reprint: (order: Order, what: { kot: boolean; bill: boolean }) => Promise<void>;
  cancel: (order: Order) => Promise<void>;
  handOver: (order: Order) => Promise<void>;
}

function useCategoryColor() {
  const { data: setup } = useBootstrap();
  return (id: number | null) => setup!.categories.find((c) => c.id === id)?.color ?? "#8a96b3";
}

/** Reloads when something changed elsewhere on the page or in the kitchen, but not on first render. */
function useReloadOn(version: number, reload: () => Promise<void>) {
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void reload();
  }, [version, reload]);
}

// ---- Live ----

function Board({ version, actions, onOpen }: { version: number; actions: Actions; onOpen: (id: number) => void }) {
  const now = useNow();
  // Open orders from any day, plus everything from today (so completed ones show).
  const open = useApi<Order[]>("/orders?status=active");
  const today = useApi<Order[]>(`/orders?date=${todayIso()}`);
  const error = open.error ?? today.error;
  const reload = async () => {
    await Promise.all([open.reload(), today.reload()]);
  };
  useReloadOn(version, reload);
  // Open orders last: that list is the fresher word on anything in both.
  const orders = open.data && today.data ? [...new Map([...today.data, ...open.data].map((o) => [o.id, o])).values()] : null;
  const cancelled = orders?.filter((o) => o.status === "cancelled").length ?? 0;

  return (
    <>
      {error && <ErrorNote onRetry={() => void reload()}>{error}</ErrorNote>}
      <div className="space-y-4">
        {LANES.map((lane) => {
          const list = (orders ?? []).filter((o) => lane.statuses.includes(o.status));
          return (
            <section key={lane.title} aria-label={lane.title} className="panel relative overflow-hidden">
              <span className={cn("absolute inset-y-0 left-0 w-1", lane.bar)} />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-5 pt-4 pb-3">
                <span className={cn("grid size-8 place-items-center rounded-lg", lane.mark)}>
                  <lane.icon className="size-4" />
                </span>
                <h2 className="font-semibold">{lane.title}</h2>
                <Pill className="bg-mist tabular">{orders ? list.length : "…"}</Pill>
                <span className="text-xs text-muted-foreground max-sm:w-full">{lane.hint}</span>
              </div>
              <div className="scroll-thin flex items-start gap-3 overflow-x-auto px-5 pb-5">
                {!orders && !error && [0, 1, 2].map((i) => <Skeleton key={i} className="h-36 w-66 shrink-0 rounded-xl" />)}
                {orders && list.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nothing here right now.</p>}
                <AnimatePresence initial={false} mode="popLayout">
                  {list.map((o) => (
                    <motion.div key={o.id} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="shrink-0">
                      <OrderCard order={o} now={now} actions={actions} onOpen={() => onOpen(o.id)} />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </section>
          );
        })}
      </div>
      {cancelled > 0 && (
        <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
          <StatusPill status="cancelled" /> {cancelled} today. See {cancelled === 1 ? "it" : "them"} in History.
        </p>
      )}
    </>
  );
}

function OrderCard({ order: o, now, actions, onOpen }: { order: Order; now: number; actions: Actions; onOpen: () => void }) {
  const color = useCategoryColor();
  return (
    <article className="flex w-66 flex-col rounded-xl border bg-card text-sm shadow-xs transition-shadow hover:shadow-card">
      <button onClick={onOpen} className="rounded-t-xl p-3.5 pb-2.5 text-left transition-colors hover:bg-royal-soft/40" aria-label={`Open order ${o.orderNo}`}>
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-base font-bold tabular">#{o.orderNo}</span>
          <span className="truncate text-xs text-muted-foreground">
            {place(o)} · {o.status === "completed" && o.completedAt ? clock(o.completedAt) : ago(o.createdAt, now)}
          </span>
        </span>
        <ul className="mt-2 space-y-1">
          {o.items.map((i) => (
            <li key={i.id} className={cn("flex items-center gap-2", i.status === "served" && "text-muted-foreground")}>
              <ColorDot color={color(i.categoryId)} className="size-2" />
              <span className="min-w-0 flex-1 truncate">
                {i.qty} × {i.name}
              </span>
              {i.status === "done" && o.status !== "completed" && <span className="text-xs font-semibold text-success-ink">Ready</span>}
              {i.status === "served" && <Check className="size-3.5 text-success" aria-label="Served" />}
              {i.status === "cooking" && <span className="text-xs font-semibold text-warning-ink">Cooking</span>}
            </li>
          ))}
        </ul>
      </button>
      <div className="mt-auto flex items-center justify-between border-t px-3.5 py-2">
        <span className="font-semibold tabular">{money(o.total)}</span>
        <div className="-mr-2 flex">
          <Button size="icon-sm" variant="ghost" title="Reprint kitchen ticket" aria-label={`Reprint kitchen ticket for order ${o.orderNo}`} onClick={() => actions.reprint(o, { kot: true, bill: false })}>
            <Printer />
          </Button>
          <Button size="icon-sm" variant="ghost" title="Reprint bill" aria-label={`Reprint bill for order ${o.orderNo}`} onClick={() => actions.reprint(o, { kot: false, bill: true })}>
            <ReceiptText />
          </Button>
          {isOpen(o) && (
            <Button size="icon-sm" variant="ghost" className="text-danger-ink" title="Cancel order" aria-label={`Cancel order ${o.orderNo}`} onClick={() => actions.cancel(o)}>
              <CircleX />
            </Button>
          )}
        </div>
      </div>
      <NextStep order={o} actions={actions} className="border-t px-3.5 py-2.5" />
    </article>
  );
}

/** What has to happen next for a cooked order. */
function NextStep({ order: o, actions, className }: { order: Order; actions: Actions; className?: string }) {
  if (o.status === "packing") {
    return (
      <div className={className}>
        <Button size="sm" className="w-full" onClick={() => actions.handOver(o)}>
          Mark handed over
        </Button>
      </div>
    );
  }
  if (o.status !== "serving" && o.status !== "served") return null;
  return (
    <div className={cn("flex items-center justify-between text-xs", className)}>
      <span className={o.status === "serving" ? "font-semibold text-success-ink" : "text-muted-foreground"}>{o.status === "serving" ? "Waiter to serve" : "Awaiting bill"}</span>
      <a href={`#/tables?table=${o.tableId}`} className="font-semibold text-royal underline-offset-4 hover:underline">
        Open table
      </a>
    </div>
  );
}

// ---- History ----

type SortKey = "orderNo" | "total";

function History({ version, onOpen }: { version: number; onOpen: (id: number) => void }) {
  const [date, setDate] = useState(todayIso());
  const [query, setQuery] = useState("");
  const [type, setType] = usePersisted<OrderType | "all">("orders.type", "all", (v) => v === "all" || ORDER_TYPES.includes(v as OrderType));
  const [status, setStatus] = usePersisted<"all" | "open" | "completed" | "cancelled">("orders.status", "all", (v) => ["all", "open", "completed", "cancelled"].includes(v as string));
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "orderNo", down: true });
  const { data, error, loading, reload } = useApi<Order[]>(`/orders?date=${date}`);
  useReloadOn(version, reload);

  const q = query.trim().toLowerCase().replace(/^#/, "");
  const rows = (data ?? [])
    .filter((o) => type === "all" || o.type === type)
    .filter((o) => status === "all" || (status === "open" ? isOpen(o) : o.status === status))
    .filter((o) => !q || [String(o.orderNo), o.customerName, o.customerPhone, o.tableNo && `table ${o.tableNo}`, ...o.items.map((i) => i.name)].some((t) => t?.toLowerCase().includes(q)))
    .sort((a, b) => (sort.down ? b[sort.key] - a[sort.key] : a[sort.key] - b[sort.key]));
  const total = rows.filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.total, 0);
  const filtered = type !== "all" || status !== "all" || q !== "";

  function exportCsv() {
    downloadCsv(`rms-orders-${date}.csv`, [
      ["Order", "Placed", "Type", "Table", "Customer", "Phone", "Items", "Subtotal (₹)", "Discount (₹)", "Total (₹)", "Payment", "Status"],
      ...rows.map((o) => [
        o.orderNo,
        new Date(o.createdAt).toLocaleString("en-IN"),
        ORDER_TYPE_LABEL[o.type],
        o.tableNo,
        o.customerName,
        o.customerPhone,
        o.items.map((i) => `${i.qty} x ${i.name}`).join("; "),
        o.subtotal / 100,
        o.discount / 100,
        o.total / 100,
        o.paymentMode?.toUpperCase(),
        statusLabel(o.status),
      ]),
    ]);
  }

  const sortable = (key: SortKey, label: string) => (
    <button onClick={() => setSort({ key, down: sort.key === key ? !sort.down : true })} className="inline-flex items-center gap-1 hover:text-foreground">
      {label} <ArrowUpDown className={cn("size-3", sort.key === key ? "text-royal" : "opacity-50")} />
    </button>
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 max-sm:w-full">
          <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => setDate(shiftDay(date, -1))}>
            <ChevronLeft />
          </Button>
          <Input type="date" aria-label="Day" className="w-40 max-sm:flex-1" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value || todayIso())} />
          <Button variant="outline" size="icon" aria-label="Next day" disabled={date >= todayIso()} onClick={() => setDate(shiftDay(date, 1))}>
            <ChevronRight />
          </Button>
        </div>
        <SearchInput className="min-w-48 flex-1 sm:max-w-72" placeholder="Search number, customer or food" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="w-40 max-sm:flex-1">
          <NativeSelect className="w-full" aria-label="Order type" value={type} onChange={(e) => setType(e.target.value as OrderType | "all")}>
            <NativeSelectOption value="all">All types</NativeSelectOption>
            {ORDER_TYPES.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {ORDER_TYPE_LABEL[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button variant="outline" className="sm:ml-auto" onClick={exportCsv} disabled={rows.length === 0}>
          <Download /> Export
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {(["all", "open", "completed", "cancelled"] as const).map((s) => (
          <Chip key={s} on={status === s} onClick={() => setStatus(s)}>
            {s === "all" ? "All" : s === "open" ? "Open" : statusLabel(s)}
          </Chip>
        ))}
        {data && (
          <p className="ml-auto text-sm text-muted-foreground max-sm:w-full max-sm:pt-1">
            {rows.length} {rows.length === 1 ? "order" : "orders"} · <span className="font-semibold text-foreground tabular">{money(total)}</span>
          </p>
        )}
      </div>
      {error && <ErrorNote onRetry={() => void reload()}>{error}</ErrorNote>}
      {!data && loading && <TableSkeleton />}
      {data && rows.length === 0 && (
        <EmptyState
          title={filtered ? "No orders match" : `No orders on ${dayLabel(date)}`}
          icon={SearchX}
          action={
            filtered && (
              <Button variant="outline" onClick={() => { setQuery(""); setType("all"); setStatus("all"); }}>
                Clear filters
              </Button>
            )
          }
        >
          {filtered ? "Try a different search or clear the filters." : "Pick another day to see its orders."}
        </EmptyState>
      )}
      {rows.length > 0 && (
        <div className={cn("panel overflow-hidden transition-opacity", loading && "opacity-60")}>
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>{sortable("orderNo", "Order")}</TableHead>
                <TableHead>Placed</TableHead>
                <TableHead>For</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">{sortable("total", "Total")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((o) => (
                <TableRow key={o.id} className="cursor-pointer" onClick={() => onOpen(o.id)}>
                  <TableCell data-primary>
                    <button className="font-semibold text-royal tabular underline-offset-4 hover:underline" aria-label={`Open order ${o.orderNo}`}>
                      #{o.orderNo}
                    </button>
                  </TableCell>
                  <TableCell data-label="Placed" className="tabular">
                    {clock(o.createdAt)}
                  </TableCell>
                  <TableCell data-label="For">
                    <span>
                      {place(o)}
                      {o.customerName && <span className="block text-xs text-muted-foreground">{o.customerName}</span>}
                    </span>
                  </TableCell>
                  <TableCell data-label="Items" className="max-w-64 truncate text-muted-foreground max-sm:overflow-visible">
                    <span className="sm:hidden">{itemCount(o)}</span>
                    <span className="max-sm:hidden" title={o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}>
                      {o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}
                    </span>
                  </TableCell>
                  <TableCell data-label="Payment">{o.paymentMode?.toUpperCase() ?? <span className="text-muted-foreground">Not paid</span>}</TableCell>
                  <TableCell data-label="Status">
                    <StatusPill status={o.status} />
                  </TableCell>
                  <TableCell data-label="Total" className={cn("text-right font-semibold tabular", o.status === "cancelled" && "text-muted-foreground line-through")}>
                    {money(o.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {data && data.length >= HISTORY_LIMIT && <p className="mt-3 text-sm text-muted-foreground">Showing the latest {HISTORY_LIMIT} orders of the day. Totals here cover only these.</p>}
    </>
  );
}

// ---- One order ----

const ITEM_STATE: Record<OrderItem["status"], { label: string; cls: string }> = {
  pending: { label: "Waiting", cls: "bg-mist text-foreground" },
  cooking: { label: "Cooking", cls: "bg-warning-soft text-warning-ink" },
  done: { label: "Ready", cls: "bg-success-soft text-success-ink" },
  served: { label: "Served", cls: "bg-mist text-muted-foreground" },
};

function OrderSheet({ id, version, actions, onClose }: { id: number | null; version: number; actions: Actions; onClose: () => void }) {
  return (
    <Sheet open={id !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-[min(28rem,100vw)] gap-0 overflow-y-auto bg-card p-0 sm:max-w-md">
        <SheetTitle className="sr-only">Order details</SheetTitle>
        <SheetDescription className="sr-only">Items, payment and timeline of this order</SheetDescription>
        {id !== null && <OrderDetails key={id} id={id} version={version} actions={actions} />}
      </SheetContent>
    </Sheet>
  );
}

function OrderDetails({ id, version, actions }: { id: number; version: number; actions: Actions }) {
  const { data: o, error, reload } = useApi<Order>(`/orders/${id}`);
  const color = useCategoryColor();
  useReloadOn(version, reload);
  if (error && !o) return <div className="p-6 pt-14"><ErrorNote onRetry={() => void reload()}>{error}</ErrorNote></div>;
  if (!o) {
    return (
      <div className="space-y-4 p-6" role="status" aria-label="Loading order">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-40" />
        <Skeleton className="h-24" />
      </div>
    );
  }

  const latest = (times: (string | null)[]) => (times.length > 0 && times.every(Boolean) ? (times as string[]).slice().sort().at(-1)! : null);
  const kitchen = o.items.filter((i) => i.startedAt || i.status === "pending" || i.status === "cooking");
  const steps: { label: string; at: string | null; icon: LucideIcon }[] = [
    { label: "Order placed", at: o.createdAt, icon: ReceiptText },
    ...(kitchen.length > 0
      ? [
          { label: "Cooking started", at: kitchen.map((i) => i.startedAt).filter((t): t is string => !!t).sort()[0] ?? null, icon: Flame },
          { label: "Everything cooked", at: latest(kitchen.map((i) => i.doneAt)), icon: ChefHat },
        ]
      : []),
    ...(o.type === "dine_in" ? [{ label: "Everything served", at: latest(o.items.map((i) => i.servedAt)), icon: Utensils }] : []),
    { label: o.type === "dine_in" ? "Bill settled" : "Handed over", at: o.completedAt, icon: Check },
  ];

  return (
    <div className="flex min-h-full flex-col">
      <div className="border-b bg-gradient-to-br from-royal-soft to-teal-soft/70 px-6 pt-6 pb-5">
        <p className="text-sm text-muted-foreground">{place(o)}</p>
        <div className="mt-0.5 flex items-center gap-3">
          <h2 className="text-3xl font-bold tabular">#{o.orderNo}</h2>
          <StatusPill status={o.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{new Date(o.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
        {(o.customerName || o.customerPhone || o.customerAddress) && (
          <div className="mt-3 space-y-1 text-sm">
            {o.customerName && <p className="font-semibold">{o.customerName}</p>}
            {o.customerPhone && (
              <a href={`tel:${o.customerPhone}`} className="flex items-center gap-2 hover:underline">
                <Phone className="size-3.5" /> {o.customerPhone}
              </a>
            )}
            {o.customerAddress && (
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-3.5 shrink-0" /> {o.customerAddress}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 space-y-7 px-6 py-5">
        <section>
          <h3 className="mb-2 text-sm font-semibold">Items</h3>
          <ul className="divide-y text-sm">
            {o.items.map((i) => (
              <li key={i.id} className="flex items-start gap-2.5 py-2.5">
                <ColorDot color={color(i.categoryId)} className="mt-1.5 size-2" />
                <span className="min-w-0 flex-1">
                  {i.qty} × {i.name}
                  {i.notes && <span className="block text-xs text-muted-foreground">› {i.notes}</span>}
                  {i.round > 1 && <span className="block text-xs text-muted-foreground">Added in round {i.round}</span>}
                </span>
                {isOpen(o) && <Pill className={ITEM_STATE[i.status].cls}>{ITEM_STATE[i.status].label}</Pill>}
                <span className="w-20 shrink-0 text-right tabular">{money(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-2 space-y-1.5 border-t pt-3 text-sm">
            <Line label="Subtotal">{money(o.subtotal)}</Line>
            {o.tax > 0 && <Line label="Tax">{money(o.tax)}</Line>}
            {o.discount > 0 && <Line label="Discount">−{money(o.discount)}</Line>}
            <div className="flex justify-between text-lg font-bold">
              <dt>Total</dt>
              <dd className="tabular">{money(o.total)}</dd>
            </div>
            <Line label="Payment">{o.paymentMode?.toUpperCase() ?? "Not paid"}</Line>
          </dl>
          {o.notes && <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm">Note: {o.notes}</p>}
        </section>

        <section>
          <h3 className="mb-3 text-sm font-semibold">Timeline</h3>
          <ol className="relative space-y-3.5 before:absolute before:inset-y-3 before:left-3.5 before:w-px before:bg-border">
            {steps
              .filter((s) => s.at || isOpen(o))
              .map((s) => (
                <li key={s.label} className={cn("relative flex items-center gap-3 text-sm", !s.at && "text-muted-foreground")}>
                  <span className={cn("grid size-7 place-items-center rounded-full ring-4 ring-card", s.at ? "bg-royal text-white" : "bg-mist")}>
                    <s.icon className="size-3.5" />
                  </span>
                  <span className="flex-1">{s.label}</span>
                  <span className="text-xs text-muted-foreground tabular">{s.at ? clock(s.at) : "Not yet"}</span>
                </li>
              ))}
            {o.status === "cancelled" && (
              <li className="relative flex items-center gap-3 text-sm text-danger-ink">
                <span className="grid size-7 place-items-center rounded-full bg-danger-soft ring-4 ring-card">
                  <CircleX className="size-3.5" />
                </span>
                Order cancelled
              </li>
            )}
          </ol>
        </section>
      </div>

      <div className="glass sticky bottom-0 space-y-2 border-t p-4">
        <NextStep order={o} actions={actions} />
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          <Button variant="outline" onClick={() => actions.reprint(o, { kot: false, bill: true })}>
            <ReceiptText /> Bill
          </Button>
          <Button variant="outline" onClick={() => actions.reprint(o, { kot: true, bill: false })}>
            <Printer /> Kitchen
          </Button>
          {isOpen(o) && (
            <Button variant="outline" className="text-danger-ink" onClick={() => actions.cancel(o)}>
              <CircleX /> Cancel
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular">{children}</dd>
    </div>
  );
}
