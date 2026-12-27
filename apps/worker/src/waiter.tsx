import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, BellRing, Check, ChefHat, Flame, Minus, Plus, Search, SearchX, StickyNote, Utensils } from "lucide-react";
import { VegMark } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { AnimatePresence, motion, PageTransition, Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { toast } from "@workspace/ui/components/sonner";
import { cn } from "@workspace/ui/lib/utils";
import { api, money, subscribeRealtime, type MenuItem, type Order, type OrderItem, type TableStatus } from "@workspace/shared";
import { alertUser } from "./alerts";
import { ErrorBar, Topbar } from "./topbar";
import { useNow } from "./use-now";
import type { Workspace } from "./app";

type View = { kind: "tables" } | { kind: "table"; tableId: number } | { kind: "add"; tableId: number };

/** What a table needs from the waiter right now. */
function tableState(order: Order | null) {
  if (!order) return { label: "Free", tone: "free" as const };
  const ready = order.items.filter((i) => i.status === "done");
  if (ready.length) return { label: `${ready.reduce((n, i) => n + i.qty, 0)} ready to serve`, tone: "ready" as const };
  if (order.items.some((i) => i.status === "pending" || i.status === "cooking")) return { label: "In kitchen", tone: "kitchen" as const };
  return { label: "Served · awaiting bill", tone: "served" as const };
}

const TONE: Record<ReturnType<typeof tableState>["tone"], string> = {
  free: "bg-mist text-muted-foreground",
  kitchen: "bg-warning-soft text-warning-ink",
  ready: "bg-success-ink text-white",
  served: "bg-royal-soft text-royal-strong",
};

export function WaiterScreen({ ws, menu }: { ws: Workspace; menu: MenuItem[] }) {
  const [tables, setTables] = useState<TableStatus[] | null>(null);
  const [view, setView] = useState<View>({ kind: "tables" });
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readySeen = useRef<Set<number> | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api<TableStatus[]>("/tables/status");
      setError(null);
      setTables(list);
      // Tell the waiter the moment food is ready at any table.
      const ready = list.flatMap((t) => (t.order?.items ?? []).filter((i) => i.status === "done").map((i) => ({ ...i, table: t.name })));
      if (readySeen.current) {
        const fresh = ready.filter((i) => !readySeen.current!.has(i.id));
        const byTable = new Map<string, typeof fresh>();
        for (const i of fresh) byTable.set(i.table, [...(byTable.get(i.table) ?? []), i]);
        for (const [table, items] of byTable) {
          alertUser(`Table ${table}: food ready`, items.map((i) => `${i.qty} × ${i.name}`).join(", "));
        }
      }
      readySeen.current = new Set(ready.map((i) => i.id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load; state is only set once the server answers
    void load();
    const unsubscribe = subscribeRealtime(() => void load(), setLive);
    const safety = setInterval(() => void load(), 60_000);
    return () => {
      unsubscribe();
      clearInterval(safety);
    };
  }, [load]);

  const readyCount = tables?.filter((t) => tableState(t.order).tone === "ready").length ?? 0;
  const table = view.kind !== "tables" ? tables?.find((t) => t.id === view.tableId) : undefined;

  return (
    <div className="app-ground relative isolate min-h-svh">
      <Topbar ws={ws} title="Tables" color="var(--color-teal-bright)" live={live} count={readyCount ? `${readyCount} with food ready` : tables ? `${tables.filter((t) => !t.order).length} of ${tables.length} free` : ""} />
      {error && <ErrorBar>{error}</ErrorBar>}

      {view.kind === "tables" && (
        <div className="mx-auto max-w-6xl p-4 sm:p-6">
          {!tables && !error && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4" role="status" aria-label="Loading tables">
              {Array.from({ length: 8 }, (_, n) => (
                <Skeleton key={n} className="h-32 rounded-2xl" />
              ))}
            </div>
          )}
          {tables?.length === 0 && (
            <div className="panel px-6 py-16 text-center text-muted-foreground">
              <Utensils className="mx-auto mb-3 size-8 text-royal" />
              <p className="text-lg font-semibold text-foreground">No tables yet</p>
              <p className="mt-1 text-sm">Ask your manager to add them in the admin app.</p>
            </div>
          )}
          {tables && tables.length > 0 && (
            <Stagger step={0.03} className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {tables.map((t) => {
                const state = tableState(t.order);
                return (
                  <StaggerItem key={t.id}>
                    <button
                      onClick={() => setView({ kind: "table", tableId: t.id })}
                      className={cn("panel lift flex h-full min-h-32 w-full flex-col justify-between gap-3 p-4 text-left", state.tone === "ready" && "border-success ring-2 ring-success")}
                    >
                      <span className="flex w-full items-baseline justify-between gap-2">
                        <span className="truncate text-2xl font-bold sm:text-3xl">{t.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{t.seats} seats</span>
                      </span>
                      <span className="flex w-full flex-wrap items-center justify-between gap-2">
                        <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", TONE[state.tone])}>{state.label}</span>
                        {t.order && <span className="tabular text-sm font-semibold">{money(t.order.total)}</span>}
                      </span>
                    </button>
                  </StaggerItem>
                );
              })}
            </Stagger>
          )}
        </div>
      )}

      {view.kind === "table" && table && (
        <TableDetail table={table} onBack={() => setView({ kind: "tables" })} onAdd={() => setView({ kind: "add", tableId: table.id })} onChanged={load} />
      )}

      {view.kind === "add" && table && (
        <AddItems
          ws={ws}
          table={table}
          menu={menu}
          onBack={() => setView({ kind: "table", tableId: table.id })}
          onSent={async () => {
            await load();
            setView({ kind: "table", tableId: table.id });
          }}
        />
      )}
    </div>
  );
}

function TableDetail({ table, onBack, onAdd, onChanged }: { table: TableStatus; onBack: () => void; onAdd: () => void; onChanged: () => Promise<void> }) {
  const order = table.order;
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const ready = order?.items.filter((i) => i.status === "done") ?? [];
  const kitchen = order?.items.filter((i) => i.status === "pending" || i.status === "cooking") ?? [];
  const served = order?.items.filter((i) => i.status === "served") ?? [];

  async function serve(itemIds?: number[]) {
    if (!order) return;
    setBusy(true);
    try {
      await api(`/orders/${order.id}/serve`, { method: "POST", body: itemIds ? { itemIds } : {} });
      await onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageTransition className="mx-auto max-w-2xl pb-32">
      <div className="flex items-center gap-3 px-4 pt-4">
        <button onClick={onBack} className="-ml-2 grid size-11 place-items-center rounded-xl hover:bg-mist" aria-label="Back to tables">
          <ArrowLeft className="size-5" />
        </button>
        <div className="flex-1">
          <h2 className="text-2xl leading-tight font-bold">Table {table.name}</h2>
          <p className="text-xs text-muted-foreground">
            {order ? `Order #${order.orderNo} · open ${Math.max(0, Math.floor((now - new Date(order.createdAt).getTime()) / 60000))} min` : `${table.seats} seats · free`}
          </p>
        </div>
        {order && <span className="tabular text-xl font-bold">{money(order.total)}</span>}
      </div>

      {!order && (
        <div className="panel mx-4 mt-4 px-6 py-14 text-center text-muted-foreground">
          <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-royal-soft to-teal-soft text-royal">
            <Utensils className="size-6" />
          </span>
          <p className="text-lg font-semibold text-foreground">Nobody's ordered here yet</p>
          <p className="mt-1 text-sm">Tap Add items to start the table's order.</p>
        </div>
      )}

      {ready.length > 0 && (
        <Section
          title="Ready to serve"
          icon={<BellRing className="size-4 text-success" />}
          action={
            <Button disabled={busy} onClick={() => serve()} className="h-11 bg-success-ink hover:bg-[#075f41] sm:h-10">
              Serve all
            </Button>
          }
        >
          {ready.map((i) => (
            <ItemRow key={i.id} item={i}>
              <Button variant="outline" disabled={busy} onClick={() => serve([i.id])} aria-label={`Serve ${i.name}`} className="h-11 border-success/50 text-success-ink sm:h-10">
                Serve
              </Button>
            </ItemRow>
          ))}
        </Section>
      )}

      {kitchen.length > 0 && (
        <Section title="In the kitchen" icon={<ChefHat className="size-4" />}>
          {kitchen.map((i) => (
            <ItemRow key={i.id} item={i}>
              {i.status === "cooking" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-ink">
                  <Flame className="size-3.5" /> Cooking
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Waiting</span>
              )}
            </ItemRow>
          ))}
        </Section>
      )}

      {served.length > 0 && (
        <Section title="Served" icon={<Check className="size-4" />}>
          {served.map((i) => (
            <ItemRow key={i.id} item={i} muted />
          ))}
        </Section>
      )}

      <div className="glass fixed inset-x-0 bottom-0 z-10 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button onClick={onAdd} className="mx-auto flex h-12 w-full max-w-2xl text-base sm:h-12">
          <Plus className="size-5" /> Add items
        </Button>
      </div>
    </PageTransition>
  );
}

function Section({ title, icon, action, children }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6 px-4">
      <div className="mb-2 flex items-center gap-2">
        {icon}
        <h3 className="font-semibold">{title}</h3>
        <span className="ml-auto">{action}</span>
      </div>
      <ul className="panel divide-y overflow-hidden">{children}</ul>
    </section>
  );
}

function ItemRow({ item, muted, children }: { item: OrderItem; muted?: boolean; children?: ReactNode }) {
  return (
    <li className={cn("flex min-h-14 items-center gap-3 px-4 py-2", muted && "text-muted-foreground")}>
      <span className="tabular w-7 font-semibold">{item.qty}×</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{item.name}</span>
        {item.notes && <span className="block truncate text-xs text-muted-foreground">{item.notes}</span>}
      </span>
      {children}
    </li>
  );
}

interface CartLine {
  menuItemId: number;
  qty: number;
  notes: string;
}

function AddItems({
  ws,
  table,
  menu,
  onBack,
  onSent,
}: {
  ws: Workspace;
  table: TableStatus;
  menu: MenuItem[];
  onBack: () => void;
  onSent: () => Promise<void>;
}) {
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const byId = useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  const visible = menu.filter(
    (m) => m.isAvailable && (categoryId === "all" || m.categoryId === categoryId) && (!query || m.name.toLowerCase().includes(query.toLowerCase())),
  );
  const qtyOf = (id: number) => cart.find((l) => l.menuItemId === id)?.qty ?? 0;
  const count = cart.reduce((n, l) => n + l.qty, 0);
  const amount = cart.reduce((s, l) => s + (byId.get(l.menuItemId)?.price ?? 0) * l.qty, 0);

  function change(id: number, delta: number) {
    setCart((c) => {
      const line = c.find((l) => l.menuItemId === id);
      if (!line) return delta > 0 ? [...c, { menuItemId: id, qty: 1, notes: "" }] : c;
      return c.map((l) => (l === line ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0);
    });
  }

  async function send() {
    setBusy(true);
    try {
      const res = await api<{ noCookCategories: string[] }>("/orders", {
        method: "POST",
        body: {
          type: "dine_in",
          tableId: table.id,
          items: cart.map((l) => ({ menuItemId: l.menuItemId, qty: l.qty, notes: l.notes || null })),
        },
      });
      toast.success(`Sent ${count} ${count === 1 ? "item" : "items"} to the kitchen for table ${table.name}`);
      if (res.noCookCategories.length) {
        toast.warning(`No cook is assigned to ${res.noCookCategories.join(", ")}`, {
          description: "Tell your manager: those foods won't reach any cook.",
          duration: 12000,
        });
      }
      await onSent();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageTransition className="mx-auto max-w-2xl pb-32">
      <div className="glass sticky top-16 z-[5] border-b px-4 pt-3 pb-3 sm:rounded-b-2xl sm:border-x">
        <div className="flex items-center gap-2">
          <button onClick={onBack} className="-ml-2 grid size-11 place-items-center rounded-xl hover:bg-mist" aria-label="Back to table">
            <ArrowLeft className="size-5" />
          </button>
          <h2 className="flex-1 text-xl font-bold">Add to table {table.name}</h2>
        </div>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Search foods" className="h-11 bg-card pl-10 sm:h-11" placeholder="Search foods" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="scrollbar-none -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4">
          {[{ id: "all" as const, name: "All", color: "" }, ...ws.categories].map((c) => (
            <button
              key={c.id}
              aria-pressed={categoryId === c.id}
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm transition-colors",
                categoryId === c.id ? "border-navy bg-navy font-semibold text-white" : "bg-card",
              )}
            >
              {c.color && <span className="size-2 rounded-full" style={{ background: c.color }} />}
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {visible.length > 0 ? (
        <ul className="panel mx-4 mt-4 divide-y overflow-hidden">
          {visible.map((m) => {
            const qty = qtyOf(m.id);
            const line = cart.find((l) => l.menuItemId === m.id);
            return (
              <li key={m.id} className={cn("px-4 py-3 transition-colors", qty > 0 && "bg-royal-soft/60")}>
                <div className="flex items-center gap-3">
                  <VegMark veg={m.isVeg} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{m.name}</span>
                    <span className="tabular text-sm text-muted-foreground">{money(m.price)}</span>
                  </span>
                  {qty > 0 && (
                    <button
                      onClick={() => setNoteFor(noteFor === m.id ? null : m.id)}
                      className={cn("grid size-11 place-items-center rounded-lg", line?.notes ? "text-royal" : "text-muted-foreground")}
                      aria-label={`Cooking note for ${m.name}`}
                      aria-expanded={noteFor === m.id}
                    >
                      <StickyNote className={cn("size-4.5", line?.notes && "fill-royal/20")} />
                    </button>
                  )}
                  {qty === 0 ? (
                    <Button variant="outline" onClick={() => change(m.id, 1)} aria-label={`Add ${m.name}`} className="h-11 px-5 text-royal sm:h-11">
                      Add
                    </Button>
                  ) : (
                    <span className="flex items-center rounded-lg bg-royal text-white">
                      <button onClick={() => change(m.id, -1)} className="grid size-11 place-items-center" aria-label={`One less ${m.name}`}>
                        <Minus className="size-4" />
                      </button>
                      <span className="tabular w-6 text-center font-semibold" aria-live="polite">
                        {qty}
                      </span>
                      <button onClick={() => change(m.id, 1)} className="grid size-11 place-items-center" aria-label={`One more ${m.name}`}>
                        <Plus className="size-4" />
                      </button>
                    </span>
                  )}
                </div>
                <AnimatePresence initial={false}>
                  {noteFor === m.id && line && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="-mx-1 overflow-hidden px-1">
                      <Input
                        autoFocus
                        aria-label={`Cooking note for ${m.name}`}
                        className="mt-3 mb-1 h-11 bg-card sm:h-11"
                        placeholder="e.g. less spicy, no onion"
                        value={line.notes}
                        onChange={(e) => setCart((c) => c.map((l) => (l.menuItemId === m.id ? { ...l, notes: e.target.value } : l)))}
                        onKeyDown={(e) => e.key === "Enter" && setNoteFor(null)}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="panel mx-4 mt-4 px-6 py-14 text-center text-muted-foreground">
          <SearchX className="mx-auto mb-3 size-7" />
          No foods match.
        </div>
      )}

      <div className="glass fixed inset-x-0 bottom-0 z-10 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button onClick={send} disabled={busy || count === 0} className="mx-auto flex h-12 w-full max-w-2xl text-base disabled:bg-mist disabled:text-muted-foreground disabled:opacity-100 sm:h-12">
          {count === 0 ? "Add foods to send" : busy ? "Sending…" : `Send to kitchen · ${count} ${count === 1 ? "item" : "items"} · ${money(amount)}`}
        </Button>
      </div>
    </PageTransition>
  );
}
