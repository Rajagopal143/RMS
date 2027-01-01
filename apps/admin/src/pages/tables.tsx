import { useState } from "react";
import { useNavigate } from "react-router";
import { Armchair, Check, ChefHat, Flame, Plus, Printer, ReceiptText, Settings2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Switch } from "@workspace/ui/components/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { api, money, PAYMENT_MODES, type Order, type DiningTable, type OrderItem, type PaymentMode, type TableStatus } from "@workspace/shared";
import { useBootstrap, useSession } from "../lib/session";
import { itemCount, ago, cleanAmount, toPaise, useApi, useNow, usePersisted, useRealtime, useUrlAction } from "../lib/hooks";
import { confirmAction } from "../lib/confirm";
import { printOrder } from "../lib/print";
import { CardsSkeleton, Chip, ColorDot, EmptyState, ErrorNote, FormField, LiveDot, PageHeader, Pill, Segmented } from "../components/bits";

type StateId = "free" | "kitchen" | "ready" | "bill";
const STATE: Record<StateId, { label: string; filter: string; pill: string; card: string }> = {
  free: { label: "Free", filter: "Free", pill: "bg-mist text-muted-foreground", card: "" },
  kitchen: { label: "In kitchen", filter: "In kitchen", pill: "bg-warning-soft text-warning-ink", card: "before:bg-warning" },
  ready: { label: "Food ready to serve", filter: "Ready to serve", pill: "bg-success-soft text-success-ink", card: "before:bg-success" },
  bill: { label: "Awaiting bill", filter: "Awaiting bill", pill: "bg-royal-soft text-royal-strong", card: "before:bg-royal" },
};

function tableState(order: Order | null): StateId {
  if (!order) return "free";
  if (order.items.some((i) => i.status === "done")) return "ready";
  if (order.items.some((i) => i.status === "pending" || i.status === "cooking")) return "kitchen";
  return "bill";
}

const ITEM_STATE: Record<OrderItem["status"], { label: string; icon: React.ReactNode }> = {
  pending: { label: "Waiting", icon: <ChefHat className="size-3.5 text-muted-foreground" /> },
  cooking: { label: "Cooking", icon: <Flame className="size-3.5 text-warning-ink" /> },
  done: { label: "Ready", icon: <span className="size-2 rounded-full bg-success" /> },
  served: { label: "Served", icon: <Check className="size-3.5 text-success" /> },
};

export function TablesPage() {
  const { user } = useSession();
  const { data: setup, reload: reloadSetup } = useBootstrap();
  const { data: tables, error, loading, reload } = useApi<TableStatus[]>("/tables/status");
  const live = useRealtime(() => void reload());
  const now = useNow();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [managing, setManaging] = useState(false);
  const [filter, setFilter] = usePersisted<StateId | "all">("tables.filter", "all", (v) => v === "all" || (typeof v === "string" && v in STATE));
  const isManager = user?.role === "owner" || user?.role === "manager";
  useUrlAction("table", (id) => {
    setFilter("all");
    setSelectedId(Number(id) || null);
  });

  const selected = tables?.find((t) => t.id === selectedId) ?? null;
  const occupied = tables?.filter((t) => t.order).length ?? 0;
  const openTotal = tables?.reduce((s, t) => s + (t.order?.total ?? 0), 0) ?? 0;
  const countOf = (id: StateId) => tables?.filter((t) => tableState(t.order) === id).length ?? 0;
  const shown = tables?.filter((t) => filter === "all" || tableState(t.order) === filter);

  return (
    <div>
      <PageHeader
        title="Tables"
        description={
          tables ? (
            <>
              {occupied} of {tables.length} occupied · <span className="font-semibold text-foreground tabular">{money(openTotal)}</span> open
            </>
          ) : (
            "What every table has ordered, live."
          )
        }
        actions={
          <>
            <span className="md:hidden">
              <LiveDot live={live} />
            </span>
            {isManager && (
              <Button variant="outline" onClick={() => setManaging(true)}>
                <Settings2 /> Manage tables
              </Button>
            )}
          </>
        }
      />
      {error && <ErrorNote onRetry={() => void reload()}>{error}</ErrorNote>}
      {!tables && loading && <CardsSkeleton />}
      {tables && tables.length === 0 && (
        <EmptyState title="No tables yet" icon={Armchair} action={isManager && <Button onClick={() => setManaging(true)}>Add tables</Button>}>
          Add your dining tables so waiters can take orders against them.
        </EmptyState>
      )}
      {tables && tables.length > 0 && (
        <>
          <div className="scrollbar-none -mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            <Chip on={filter === "all"} onClick={() => setFilter("all")}>
              All <span className="opacity-70 tabular">{tables.length}</span>
            </Chip>
            {(Object.keys(STATE) as StateId[]).map((id) => (
              <Chip key={id} on={filter === id} onClick={() => setFilter(id)}>
                {STATE[id].filter} <span className="opacity-70 tabular">{countOf(id)}</span>
              </Chip>
            ))}
          </div>
          <div className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-6", selected && "lg:grid-cols-[minmax(0,1fr)_400px]")}>
            {shown?.length === 0 ? (
              <EmptyState title={`No tables are ${STATE[filter as StateId].filter.toLowerCase()}`} icon={Armchair} action={<Button variant="outline" onClick={() => setFilter("all")}>Show all tables</Button>} />
            ) : (
              <Stagger step={0.025} className="grid auto-rows-min grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">
                {shown?.map((t) => {
                  const state = STATE[tableState(t.order)];
                  const items = t.order?.items ?? [];
                  return (
                    <StaggerItem key={t.id}>
                      <button
                        onClick={() => setSelectedId(t.id === selectedId ? null : t.id)}
                        aria-pressed={t.id === selectedId}
                        className={cn(
                          "lift relative flex h-full min-h-36 w-full flex-col overflow-hidden rounded-2xl border p-3.5 text-left sm:p-4",
                          t.order ? "bg-card shadow-card before:absolute before:inset-y-0 before:left-0 before:w-1" : "border-dashed bg-card/60",
                          state.card,
                          t.id === selectedId && "border-royal ring-2 ring-royal",
                        )}
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-display text-2xl font-bold">{t.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{t.order ? ago(t.order.createdAt, now) : `${t.seats} seats`}</span>
                        </span>
                        <Pill className={cn("mt-1.5", state.pill)}>{state.label}</Pill>
                        {t.order && (
                          <>
                            <span className="mt-auto flex gap-0.5 pt-4">
                              {items.map((i) => (
                                <span
                                  key={i.id}
                                  className={cn("h-1.5 flex-1 rounded-full transition-colors duration-500", i.status === "pending" && "bg-mist", i.status === "cooking" && "bg-warning", i.status === "done" && "bg-success", i.status === "served" && "bg-navy")}
                                />
                              ))}
                            </span>
                            <span className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                              <span className="text-xs text-muted-foreground">
                                #{t.order.orderNo} · {itemCount(t.order)}
                              </span>
                              <span className="font-semibold tabular">{money(t.order.total)}</span>
                            </span>
                          </>
                        )}
                      </button>
                    </StaggerItem>
                  );
                })}
              </Stagger>
            )}
            {selected && setup && (
              // On phones the selected table's panel sits above the grid, where the tap happened.
              <div key={selected.id} className="order-first animate-in duration-300 fade-in-0 slide-in-from-right-4 lg:sticky lg:top-22 lg:order-none">
                <TablePanel table={selected} now={now} onChanged={reload} onClose={() => setSelectedId(null)} />
              </div>
            )}
          </div>
        </>
      )}
      {managing && (
        <ManageTables
          onClose={() => setManaging(false)}
          onChanged={async () => {
            await Promise.all([reload(), reloadSetup()]);
          }}
        />
      )}
    </div>
  );
}

function TablePanel({ table, now, onChanged, onClose }: { table: TableStatus; now: number; onChanged: () => Promise<void>; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: setup } = useBootstrap();
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [discount, setDiscount] = useState("");
  const [busy, setBusy] = useState(false);
  const order = table.order;
  const categoryColor = (id: number | null) => setup!.categories.find((c) => c.id === id)?.color ?? "#8a96b3";

  async function print(what: { kot: boolean; bill: boolean }, target: Order) {
    const results = await printOrder(target, setup!, what);
    if (results.length === 0) toast.info("No printer is set up for this");
    for (const r of results) {
      if (r.ok) toast.success(`Printed ${r.label}`);
      else toast.error(`${r.label}: ${r.error}`);
    }
  }

  if (!order) {
    return (
      <aside className="ticket h-fit px-5 pb-6 pt-4">
        <div className="flex items-start justify-between">
          <h2 className="text-2xl font-bold">Table {table.name}</h2>
          <CloseButton onClick={onClose} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Free · {table.seats} seats</p>
        <Button className="mt-4 w-full" onClick={() => navigate(`/pos?table=${table.id}`)}>
          <Plus /> Start an order
        </Button>
      </aside>
    );
  }

  const inKitchen = order.items.filter((i) => i.status === "pending" || i.status === "cooking");
  const discountPaise = Math.min(toPaise(discount), order.subtotal);
  const payable = order.subtotal - discountPaise;
  const rounds = [...new Set(order.items.map((i) => i.round))];

  async function settle() {
    setBusy(true);
    try {
      const closed = await api<Order>(`/orders/${order!.id}/settle`, { method: "POST", body: { paymentMode, discount: discountPaise } });
      toast.success(`Table ${table.name} settled · ${money(closed.total)} by ${paymentMode.toUpperCase()}`);
      await print({ kot: false, bill: true }, closed);
      setDiscount("");
      onClose();
      await onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    const ok = await confirmAction({
      title: `Cancel order #${order!.orderNo} for table ${table.name}?`,
      description: "The kitchen stops cooking it and the table is freed. This can't be undone.",
      confirmLabel: "Cancel order",
      cancelLabel: "Keep order",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`/orders/${order!.id}/cancel`, { method: "POST" });
      onClose();
      await onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <aside className="ticket h-fit px-5 pt-4" style={{ ["--ticket-accent" as string]: "var(--color-royal)" }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Table {table.name}</h2>
          <p className="text-sm text-muted-foreground">
            Order #{order.orderNo} · open {ago(order.createdAt, now)}
            {order.customerName && ` · ${order.customerName}`}
          </p>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      <hr className="ticket-rule my-3" />
      <div className="scroll-thin -mr-2 max-h-[38vh] space-y-3 overflow-y-auto pr-2">
        {rounds.map((round) => (
          <div key={round}>
            {rounds.length > 1 && <p className="mb-1 text-xs font-semibold text-muted-foreground">Round {round}</p>}
            <ul className="space-y-1">
              {order.items
                .filter((i) => i.round === round)
                .map((i) => (
                  <li key={i.id} className={cn("flex items-center gap-2", i.status === "served" && "text-muted-foreground")}>
                    <ColorDot color={categoryColor(i.categoryId)} />
                    <span className="min-w-0 flex-1 truncate">
                      {i.qty} × {i.name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs" title={ITEM_STATE[i.status].label}>
                      {ITEM_STATE[i.status].icon}
                      {ITEM_STATE[i.status].label}
                    </span>
                    <span className="w-20 text-right tabular">{money(i.price * i.qty)}</span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      <hr className="ticket-rule my-3" />
      <div className="space-y-1 text-sm">
        <Row label="Subtotal" value={money(order.subtotal)} />
        <div className="flex items-center justify-between">
          <span>Discount ₹</span>
          <Input
            className="h-9 w-24 text-right tabular sm:h-7"
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(cleanAmount(e.target.value))}
            aria-label="Discount in rupees"
          />
        </div>
        <div className="flex justify-between pt-1 text-xl font-bold">
          <span>To pay</span>
          <span>{money(payable)}</span>
        </div>
      </div>

      <Segmented id="settle-payment" label="Payment" className="mt-3" value={paymentMode} onChange={setPaymentMode} options={PAYMENT_MODES.map((m) => ({ value: m, label: m === "upi" ? "UPI" : m === "cash" ? "Cash" : "Card" }))} />
      {inKitchen.length > 0 && (
        <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs">
          {inKitchen.length} {inKitchen.length === 1 ? "food is" : "foods are"} still in the kitchen. You can settle once {inKitchen.length === 1 ? "it's" : "they're"} ready.
        </p>
      )}
      <Button size="lg" className="mt-3 h-12 w-full rounded-xl" disabled={busy || inKitchen.length > 0} onClick={settle}>
        <ReceiptText /> Settle & print bill · {money(payable)}
      </Button>
      <div className="mb-3 mt-2 grid grid-cols-3 gap-1.5">
        <Button size="sm" variant="outline" onClick={() => navigate(`/pos?table=${table.id}`)}>
          <Plus /> Add items
        </Button>
        <Button size="sm" variant="outline" onClick={() => print({ kot: false, bill: true }, { ...order, discount: discountPaise, total: payable, paymentMode })}>
          <ReceiptText /> Print bill
        </Button>
        <Button size="sm" variant="outline" onClick={() => print({ kot: true, bill: false }, order)}>
          <Printer /> KOT
        </Button>
      </div>
      <button onClick={cancel} className="mb-3 min-h-8 w-full text-xs text-danger-ink underline-offset-4 hover:underline">
        Cancel this order
      </button>
    </aside>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon-sm" className="-mr-2" onClick={onClick} aria-label="Close table">
      <X />
    </Button>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}

function ManageTables({ onClose, onChanged }: { onClose: () => void; onChanged: () => Promise<void> }) {
  const { data: setup } = useBootstrap();
  // Local copy so every change shows at once; the pages behind refresh in the background.
  const [tables, setTables] = useState<DiningTable[]>(setup!.tables);
  const nextName = (list: DiningTable[]) => {
    const used = new Set(list.map((t) => t.name.toLowerCase()));
    let n = list.length + 1;
    while (used.has(`t${n}`)) n++;
    return `T${n}`;
  };
  const [name, setName] = useState(() => nextName(setup!.tables));
  const [seats, setSeats] = useState("4");
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    try {
      const created = await api<DiningTable>("/tables", { method: "POST", body: { name: name.trim(), seats: Number(seats), sortOrder: tables.length + 1 } });
      const next = [...tables, created];
      setTables(next);
      setName(nextName(next));
      toast.success(`Table ${created.name} added`);
      void onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(t: DiningTable, isActive: boolean) {
    setTables((list) => list.map((x) => (x.id === t.id ? { ...x, isActive } : x)));
    try {
      await api(`/tables/${t.id}`, { method: "PATCH", body: { isActive } });
      void onChanged();
    } catch (e) {
      setTables((list) => list.map((x) => (x.id === t.id ? { ...x, isActive: !isActive } : x)));
      toast.error((e as Error).message);
    }
  }

  async function remove(t: DiningTable) {
    if (!(await confirmAction({ title: `Delete table ${t.name}?`, description: "Past orders keep the table's name.", confirmLabel: "Delete table", destructive: true }))) return;
    try {
      await api(`/tables/${t.id}`, { method: "DELETE" });
      setTables((list) => list.filter((x) => x.id !== t.id));
      toast.success(`Table ${t.name} deleted`);
      void onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const duplicate = tables.some((t) => t.name.toLowerCase() === name.trim().toLowerCase());

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tables</DialogTitle>
          <DialogDescription>Waiters see these on their phones. Turn a table off to hide it without deleting its history.</DialogDescription>
        </DialogHeader>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {tables.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">No tables yet. Add your first one below.</p>}
          {tables.map((t) => (
            <div key={t.id} className={cn("flex items-center gap-3 rounded-md px-1 py-1.5", !t.isActive && "opacity-50")}>
              <span className="w-16 font-display text-lg font-semibold">{t.name}</span>
              <span className="flex-1 text-sm text-muted-foreground">{t.seats} seats</span>
              <Switch checked={t.isActive} onCheckedChange={(v) => toggle(t, v)} aria-label={`${t.name} in use`} />
              <Button size="icon" variant="ghost" className="size-8 text-danger-ink" aria-label={`Delete ${t.name}`} onClick={() => remove(t)}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
        <form
          className="grid grid-cols-[1fr_80px_auto] items-end gap-2 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && name.trim() && Number(seats) && !duplicate) void add();
          }}
        >
          <FormField label="Table name" htmlFor="t-name">
            <Input id="t-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={duplicate} />
          </FormField>
          <FormField label="Seats" htmlFor="t-seats">
            <Input id="t-seats" inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value.replace(/\D/g, ""))} />
          </FormField>
          <Button type="submit" disabled={busy || !name.trim() || !Number(seats) || duplicate}>
            <Plus /> {busy ? "Adding…" : "Add"}
          </Button>
          {duplicate && <p className="col-span-3 text-xs text-danger-ink">There's already a table called {name.trim()}.</p>}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
