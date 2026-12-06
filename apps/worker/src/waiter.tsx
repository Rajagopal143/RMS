/**
 * Table service on a waiter's phone. A table can hold several bills; each is a paper ticket. The floor
 * answers "which table needs me now?", a table answers "which bill is which, and what do I add or carry?".
 * The view lives in the address, so the phone's back button works.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRightLeft, Check, Minus, Pencil, Plus, Search, StickyNote, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@workspace/ui/components/sheet";
import { toast } from "@workspace/ui/components/sonner";
import { cn } from "@workspace/ui/lib/utils";
import {
  api,
  billName,
  formatMoney,
  MAX_BILL_LABEL,
  subscribeRealtime,
  tableMark,
  type MenuItem,
  type Order,
  type OrderItem,
  type TableStatus,
} from "@workspace/shared";
import { alertUser } from "./alerts";
import { Topbar, useNow } from "./topbar";
import type { Workspace } from "./app";

// ---- Where we are: #/ the floor, #/t/3 a table (?b=bill), #/t/3/add (?b=bill|new) adding foods ----

type Bill = number | "new" | null;
type View = { kind: "floor" } | { kind: "table" | "add"; tableId: number; bill: Bill };
type Go = (v: View, replace?: boolean) => void;

function readView(): View {
  const match = location.hash.match(/^#\/t\/(\d+)(\/add)?(?:\?b=(\d+|new))?$/);
  if (!match) return { kind: "floor" };
  const bill = match[3] === "new" ? "new" : match[3] ? Number(match[3]) : null;
  return { kind: match[2] ? "add" : "table", tableId: Number(match[1]), bill };
}

const address = (v: View) => (v.kind === "floor" ? "#/" : `#/t/${v.tableId}${v.kind === "add" ? "/add" : ""}${v.bill ? `?b=${v.bill}` : ""}`);

function useView() {
  const [view, setView] = useState(readView);
  useEffect(() => {
    const follow = () => setView(readView());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const go = useCallback<Go>((next, replace = false) => {
    if (replace) {
      history.replaceState(null, "", address(next));
      setView(next);
    } else location.hash = address(next);
  }, []);
  return [view, go] as const;
}

// ---- Bills ----

const readyItems = (o: Order) => o.items.filter((i) => i.status === "done");
const units = (items: OrderItem[]) => items.reduce((n, i) => n + i.qty, 0);
const tableTotal = (t: TableStatus) => t.orders.reduce((s, o) => s + o.total, 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What a bill needs: food to carry, still cooking, or everything on the table. */
function billState(o: Order) {
  const ready = units(readyItems(o));
  if (ready) return { tone: "ready" as const, label: `${ready} ready` };
  if (o.items.some((i) => i.status === "pending" || i.status === "cooking")) return { tone: "kitchen" as const, label: "In kitchen" };
  return { tone: "served" as const, label: "Served" };
}

function StateMark({ order }: { order: Order }) {
  const s = billState(order);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-sans text-[13px]">
      {s.tone === "served" ? (
        <Check aria-hidden className="size-3.5 text-muted-foreground" />
      ) : (
        <span aria-hidden className={cn("size-2 rounded-full", s.tone === "ready" ? "bg-basil" : "bg-turmeric")} />
      )}
      <span className={s.tone === "ready" ? "font-semibold text-basil" : "text-muted-foreground"}>{s.label}</span>
    </span>
  );
}

const money = (paise: number) => <span className="tabular whitespace-nowrap">{formatMoney(paise)}</span>;

/** Runs a change and refreshes; says what went wrong if it did. */
function useAction(refresh: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (change: () => Promise<unknown>, done?: string) => {
      setBusy(true);
      try {
        await change();
        if (done) toast.success(done);
        return true;
      } catch (e) {
        toast.error((e as Error).message);
        return false;
      } finally {
        await refresh();
        setBusy(false);
      }
    },
    [refresh],
  );
  return [busy, run] as const;
}

const serve = (orderId: number, itemIds?: number[]) => api(`/orders/${orderId}/serve`, { method: "POST", body: itemIds ? { itemIds } : {} });

export function WaiterScreen({ ws, menu }: { ws: Workspace; menu: MenuItem[] }) {
  const [tables, setTables] = useState<TableStatus[] | null>(null);
  const [view, go] = useView();
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readySeen = useRef<Set<number> | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api<TableStatus[]>("/tables/status");
      setError(null);
      setTables(list);
      // Tell the waiter the moment food is ready for any bill.
      const ready = list.flatMap((t) => t.orders.flatMap((o) => readyItems(o).map((i) => ({ ...i, where: tableMark(t.name, o.billLabel) }))));
      if (readySeen.current) {
        const fresh = ready.filter((i) => !readySeen.current!.has(i.id));
        for (const where of new Set(fresh.map((i) => i.where))) {
          alertUser(`Table ${where}: food ready`, fresh.filter((i) => i.where === where).map((i) => `${i.qty} × ${i.name}`).join(", "));
        }
      }
      readySeen.current = new Set(ready.map((i) => i.id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const unsubscribe = subscribeRealtime(() => void load(), setLive);
    const safety = setInterval(() => void load(), 60_000);
    return () => {
      unsubscribe();
      clearInterval(safety);
    };
  }, [load]);

  const place = view.kind === "floor" ? "floor" : `${view.kind}${view.tableId}`;
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which an effect must not.
    void window.scrollTo(0, 0);
  }, [place]);

  const toCarry = tables?.reduce((n, t) => n + t.orders.reduce((m, o) => m + units(readyItems(o)), 0), 0) ?? 0;
  const table = view.kind !== "floor" ? tables?.find((t) => t.id === view.tableId) : undefined;

  return (
    <div className="min-h-svh bg-background">
      <Topbar ws={ws} title="Tables" color="var(--color-turmeric)" live={live} count={toCarry ? `${toCarry} to carry` : ""} />
      {error && (
        <p className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2 text-sm text-chili">
          <span>{error}</span>
          <button onClick={() => void load()} className="h-9 font-semibold underline">
            Retry
          </button>
        </p>
      )}

      {!tables && !error && <FloorSkeleton />}
      {tables && view.kind === "floor" && <Floor tables={tables} go={go} refresh={load} />}
      {tables && view.kind !== "floor" && !table && <p className="p-8 text-center text-muted-foreground">That table is no longer set up.</p>}
      {table && view.kind === "table" && <TableView key={table.id} table={table} bill={view.bill} go={go} refresh={load} />}
      {table && view.kind === "add" && <AddFoods key={table.id} ws={ws} menu={menu} table={table} bill={view.bill} go={go} refresh={load} />}
    </div>
  );
}

// ---- The floor ----

function Floor({ tables, go, refresh }: { tables: TableStatus[]; go: Go; refresh: () => Promise<void> }) {
  const [busy, run] = useAction(refresh);
  const carry = tables.flatMap((t) => t.orders.filter((o) => readyItems(o).length).map((o) => ({ table: t, order: o })));
  const occupied = tables.filter((t) => t.orders.length);
  const bills = occupied.reduce((n, t) => n + t.orders.length, 0);

  if (tables.length === 0) {
    return <p className="px-6 py-16 text-center text-muted-foreground">No tables yet. Ask your manager to add them in the admin app.</p>;
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-4">
      <p className="text-[15px]">
        <span className="font-semibold">
          {carry.length ? `Food to carry to ${[...new Set(carry.map((c) => c.table.name))].join(", ")}. ` : "Nothing waiting to be carried. "}
        </span>
        <span className="text-muted-foreground">
          {occupied.length ? (
            <>
              {plural(occupied.length, "table")}, {plural(bills, "bill")}, {money(occupied.reduce((s, t) => s + tableTotal(t), 0))} open
            </>
          ) : (
            "Every table is free."
          )}
        </span>
      </p>

      {carry.length > 0 && (
        <ul className="mt-3 max-w-xl divide-y rounded-lg border bg-card" aria-label="Ready to carry">
          {carry.map(({ table, order }) => (
            <li key={order.id} className="flex items-center gap-3 py-2.5 pl-4 pr-3">
              <button className="min-w-0 flex-1 text-left" onClick={() => go({ kind: "table", tableId: table.id, bill: order.id })}>
                <span className="tabular block text-lg font-semibold">{tableMark(table.name, order.billLabel)}</span>
                <span className="line-clamp-2 text-sm text-muted-foreground">
                  {readyItems(order)
                    .map((i) => `${i.qty} × ${i.name}`)
                    .join(", ")}
                </span>
              </button>
              <button
                disabled={busy}
                onClick={() => run(() => serve(order.id), `Served ${tableMark(table.name, order.billLabel)}`)}
                className="h-11 shrink-0 rounded-md bg-ink px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Served
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {tables.map((t) => (
          <button
            key={t.id}
            onClick={() => go({ kind: t.orders.length ? "table" : "add", tableId: t.id, bill: null })}
            className={cn("flex min-h-28 flex-col rounded-lg border bg-card p-3 text-left active:bg-muted", t.orders.some((o) => readyItems(o).length) && "border-basil")}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="font-display text-[26px] font-semibold leading-none">{t.name}</span>
              <span className="text-[13px] text-muted-foreground">{t.seats} seats</span>
            </span>
            {t.orders.length === 0 ? (
              <>
                <span className="mt-1 text-[13px] text-muted-foreground">Free</span>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-sm font-semibold">
                  <Plus aria-hidden className="size-4" /> Start a bill
                </span>
              </>
            ) : (
              <span className="mt-3 flex flex-col gap-1.5">
                {t.orders.map((o) => (
                  <span key={o.id} className="block rounded-sm bg-background px-2 py-1.5">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-[13px]">
                      <span className="max-w-full truncate font-medium">{billName(o)}</span>
                      {money(o.total)}
                    </span>
                    <StateMark order={o} />
                  </span>
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function FloorSkeleton() {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 py-4 sm:grid-cols-3 lg:grid-cols-4" aria-label="Loading tables">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-28 rounded-lg border bg-card p-3">
          <div className="h-6 w-12 rounded bg-muted" />
          <div className="mt-12 h-4 w-20 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

// ---- One table: its bills side by side, the chosen one as a ticket ----

function BackBar({ title, meta, onBack, label }: { title: string; meta?: ReactNode; onBack: () => void; label: string }) {
  return (
    // Fixed under the top bar, so the table you are on stays in sight.
    <div className="sticky top-[calc(57px+env(safe-area-inset-top))] z-10 flex items-center gap-1 bg-background px-2 py-2">
      <button onClick={onBack} className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted" aria-label={label}>
        <ArrowLeft className="size-5" />
      </button>
      <div className="min-w-0">
        <h2 className="truncate font-display text-[22px] font-semibold leading-tight">{title}</h2>
        {meta && <p className="text-[13px] text-muted-foreground">{meta}</p>}
      </div>
    </div>
  );
}

/** Which bill: one stub each, plus a blank one for another. */
function BillRail({ bills, selected, onSelect, onNew, newSelected }: { bills: Order[]; selected: number | null; onSelect: (id: number) => void; onNew: () => void; newSelected?: boolean }) {
  return (
    <div className="flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none]" role="group" aria-label="Bills at this table">
      {bills.map((o) => (
        <button
          key={o.id}
          aria-pressed={selected === o.id}
          onClick={() => onSelect(o.id)}
          className={cn("flex min-w-28 max-w-44 shrink-0 flex-col items-start rounded-md border bg-card px-3 py-2 text-left", selected === o.id && "border-ink ring-1 ring-ink")}
        >
          <span className="w-full truncate text-sm font-semibold">{billName(o)}</span>
          <span className="text-[15px]">{money(o.total)}</span>
          <StateMark order={o} />
        </button>
      ))}
      <button
        aria-pressed={!!newSelected}
        onClick={onNew}
        className={cn(
          "flex min-w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed px-3 py-2 text-sm font-medium",
          newSelected ? "border-ink bg-card ring-1 ring-ink" : "border-ink/30",
        )}
      >
        <Plus className="size-4" /> New bill
      </button>
    </div>
  );
}

const PRIMARY = "flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-md bg-ink px-4 text-[15px] font-semibold text-white disabled:bg-steel disabled:text-muted-foreground";
const SECONDARY = "flex h-12 shrink-0 items-center gap-2 rounded-md border bg-card px-4 text-[15px] font-semibold";

function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      <div className="mx-auto flex max-w-xl gap-2">{children}</div>
    </div>
  );
}

function TableView({ table, bill, go, refresh }: { table: TableStatus; bill: Bill; go: Go; refresh: () => Promise<void> }) {
  const now = useNow();
  const [busy, run] = useAction(refresh);
  /** Splitting: how many of each food are picked. Null while not splitting. */
  const [moving, setMoving] = useState<Record<number, number> | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  /** The food being changed, if any. */
  const [editing, setEditing] = useState<number | null>(null);
  const order = table.orders.find((o) => o.id === bill) ?? table.orders[0] ?? null;
  const movingCount = Object.values(moving ?? {}).reduce((n, q) => n + q, 0);
  const stopMoving = () => {
    setMoving(null);
    setChoosing(false);
  };

  // Changing bills, or one being settled elsewhere, drops any half-finished split or rename.
  useEffect(() => {
    stopMoving();
    setRenaming(false);
  }, [order?.id]);

  const pick = (itemId: number, qty: number) =>
    setMoving((m) => {
      const next = { ...m };
      if (qty) next[itemId] = qty;
      else delete next[itemId];
      return next;
    });

  async function move(target: { toOrderId: number } | { newLabel: string }) {
    if (!order) return;
    const items = Object.entries(moving ?? {}).map(([itemId, qty]) => ({ itemId: Number(itemId), qty }));
    const result: { to?: Order } = {};
    const ok = await run(async () => {
      result.to = (await api<{ to: Order }>(`/orders/${order.id}/move`, { method: "POST", body: { items, ...target } })).to;
    });
    if (!ok || !result.to) return;
    stopMoving();
    toast.success(`Moved ${movingCount} to ${billName(result.to)}`);
    go({ kind: "table", tableId: table.id, bill: result.to.id }, true);
  }

  const groups = order
    ? [
        { key: "ready", title: "Ready to carry", items: readyItems(order) },
        { key: "kitchen", title: "In the kitchen", items: order.items.filter((i) => i.status === "pending" || i.status === "cooking") },
        { key: "served", title: "Served", items: order.items.filter((i) => i.status === "served") },
      ].filter((g) => g.items.length)
    : [];

  return (
    <div className="mx-auto max-w-xl pb-32">
      <BackBar
        label="Back to all tables"
        onBack={() => go({ kind: "floor" })}
        title={`Table ${table.name}`}
        meta={
          table.orders.length ? (
            <>
              {table.seats} seats, {plural(table.orders.length, "bill")}, {money(tableTotal(table))} open
            </>
          ) : (
            `${table.seats} seats, free`
          )
        }
      />

      {order && (
        <BillRail
          bills={table.orders}
          selected={order.id}
          onSelect={(id) => go({ kind: "table", tableId: table.id, bill: id }, true)}
          onNew={() => go({ kind: "add", tableId: table.id, bill: "new" })}
        />
      )}

      {!order ? (
        <div className="mx-4 mt-4 rounded-lg border border-dashed border-ink/30 px-5 py-10 text-center">
          <p className="font-display text-lg font-semibold">No bill yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Add foods to start one. You can open more bills for the same table afterwards.</p>
        </div>
      ) : (
        <article className="ticket mx-4 px-4 pt-3" style={{ boxShadow: "none" }} aria-label={billName(order)}>
          <header className="flex flex-wrap items-start justify-between gap-x-3">
            <div className="min-w-0">
              {renaming ? (
                <RenameBill order={order} busy={busy} run={run} onDone={() => setRenaming(false)} />
              ) : (
                <button className="flex min-h-9 max-w-full items-center gap-2" onClick={() => setRenaming(true)}>
                  <span className="truncate font-sans text-lg font-semibold">{billName(order)}</span>
                  <Pencil aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="sr-only">Rename</span>
                </button>
              )}
              <p className="font-sans text-[13px] text-muted-foreground">
                Order #{order.orderNo}, open {Math.max(0, Math.floor((now - new Date(order.createdAt).getTime()) / 60000))} min
              </p>
            </div>
            {!renaming && (
              <span className="pt-2">
                <StateMark order={order} />
              </span>
            )}
          </header>

          {groups.map((g) => (
            <section key={g.key} className="mt-3">
              <hr className="ticket-rule" />
              <div className="flex min-h-10 items-center justify-between gap-3 font-sans">
                <h3 className="font-sans text-[13px] font-semibold tracking-normal text-muted-foreground">{g.title}</h3>
                {g.key === "ready" && !moving && g.items.length > 1 && (
                  <button disabled={busy} onClick={() => run(() => serve(order.id), "Served")} className="h-10 px-1 text-sm font-semibold underline underline-offset-4 disabled:opacity-50">
                    All served
                  </button>
                )}
              </div>
              <ul>
                {g.items.map((i) => {
                  const detail = i.notes;
                  const waiting = i.status === "pending" || i.status === "cooking";
                  // Not cooked yet. Water and the like never go to a cook: theirs can change until carried out.
                  const editable = waiting || (i.categoryId === null && i.status === "done");
                  return (
                    <li key={i.id}>
                      <div className="flex min-h-12 items-center gap-3 py-1.5">
                        <span className="w-7 shrink-0 font-semibold">{i.qty}×</span>
                        <span className="min-w-0 flex-1 font-sans text-[15px]">
                          <span className="block">{i.name}</span>
                          {detail && <span className="block text-[13px] text-muted-foreground">{detail}</span>}
                        </span>
                        {moving ? (
                          <Picker item={i} value={moving[i.id] ?? 0} onChange={(q) => pick(i.id, q)} />
                        ) : (
                          <>
                            {g.key === "ready" ? (
                              <button disabled={busy} onClick={() => run(() => serve(order.id, [i.id]))} className="h-10 shrink-0 rounded-md bg-ink px-4 font-sans text-sm font-semibold text-white disabled:opacity-50">
                                Served
                              </button>
                            ) : (
                              money(i.price * i.qty)
                            )}
                            {editable && (
                              <button
                                onClick={() => setEditing(editing === i.id ? null : i.id)}
                                aria-expanded={editing === i.id}
                                aria-label={`Edit ${i.name}`}
                                className={cn("grid size-11 shrink-0 place-items-center rounded-md border font-sans", editing === i.id && "bg-ink text-white")}
                              >
                                <Pencil className="size-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                      {editing === i.id && editable && !moving && (
                        <EditFood
                          item={i}
                          busy={busy}
                          withNote={waiting}
                          save={async (qty, notes) => {
                            const done = qty === 0 ? `Removed ${i.name}` : `Updated ${i.name}`;
                            if (await run(() => api(`/orders/${order.id}/items/${i.id}`, { method: "PATCH", body: { qty, notes } }), done)) setEditing(null);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          <hr className="ticket-rule mt-2" />
          <p className="flex items-baseline justify-between gap-3 py-3">
            <span className="font-sans text-[15px] font-semibold">{order.discount ? "Total after discount" : "Total"}</span>
            <span className="text-2xl font-semibold">{money(order.total)}</span>
          </p>
        </article>
      )}

      <BottomBar>
        {moving ? (
          <>
            <button onClick={stopMoving} className={SECONDARY}>
              Cancel
            </button>
            <button disabled={!movingCount} onClick={() => setChoosing(true)} className={PRIMARY}>
              {movingCount ? `Move ${movingCount} to…` : "Pick foods to move"}
            </button>
          </>
        ) : (
          <>
            {order && (
              <button onClick={() => setMoving({})} className={SECONDARY}>
                <ArrowRightLeft className="size-4" /> Split
              </button>
            )}
            <button onClick={() => go({ kind: "add", tableId: table.id, bill: order?.id ?? null })} className={PRIMARY}>
              <Plus className="size-5 shrink-0" />
              <span className="truncate">{!order ? "Start a bill" : table.orders.length > 1 ? `Add to ${billName(order)}` : "Add foods"}</span>
            </button>
          </>
        )}
      </BottomBar>

      {order && (
        <MoveSheet
          open={choosing}
          onClose={() => setChoosing(false)}
          count={movingCount}
          from={order}
          bills={table.orders.filter((o) => o.id !== order.id)}
          wholeBill={order.items.every((i) => moving?.[i.id] === i.qty)}
          busy={busy}
          onPick={move}
        />
      )}
    </div>
  );
}

/** Change how many, or the cooking note, or take the food off. Nothing changes until it's saved. */
function EditFood({ item, busy, withNote, save }: { item: OrderItem; busy: boolean; withNote: boolean; save: (qty: number, notes: string | null) => void }) {
  const [qty, setQty] = useState(item.qty);
  const [note, setNote] = useState(item.notes ?? "");
  const step = "grid size-11 place-items-center rounded-md border bg-card disabled:opacity-40";
  return (
    <form
      className="mb-2 space-y-2 rounded-md bg-muted p-2 font-sans"
      onSubmit={(e) => {
        e.preventDefault();
        save(qty, note.trim() || null);
      }}
    >
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setQty(qty - 1)} disabled={qty <= 1} className={step} aria-label={`One fewer ${item.name}`}>
          <Minus className="size-4" />
        </button>
        <span className="tabular w-8 text-center text-lg font-semibold" aria-live="polite">
          {qty}
        </span>
        <button type="button" onClick={() => setQty(qty + 1)} className={step} aria-label={`One more ${item.name}`}>
          <Plus className="size-4" />
        </button>
        <button type="button" disabled={busy} onClick={() => save(0, null)} className="ml-auto h-11 rounded-md border border-chili px-3 text-sm font-semibold text-chili disabled:opacity-50">
          Remove
        </button>
      </div>
      <div className="flex gap-2">
        {withNote && (
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Cooking note" aria-label={`Cooking note for ${item.name}`} className="h-11 min-w-0 flex-1 rounded-md border bg-card px-3 text-[15px]" />
        )}
        <button disabled={busy || (qty === item.qty && (note.trim() || null) === (item.notes ?? null))} className="ml-auto h-11 shrink-0 rounded-md bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50">
          Save
        </button>
      </div>
    </form>
  );
}

function RenameBill({ order, busy, run, onDone }: { order: Order; busy: boolean; run: (change: () => Promise<unknown>) => Promise<boolean>; onDone: () => void }) {
  const [label, setLabel] = useState(order.billLabel ?? "");
  return (
    <form
      className="flex items-center gap-2 font-sans"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => api(`/orders/${order.id}/bill`, { method: "PATCH", body: { label: label.trim() } }))) onDone();
      }}
    >
      <input
        autoFocus
        value={label}
        maxLength={MAX_BILL_LABEL}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Name, e.g. Ravi"
        aria-label="Bill name"
        className="h-10 w-40 rounded-md border bg-card px-3 text-[15px]"
      />
      <button disabled={busy || !label.trim()} className="h-10 rounded-md bg-ink px-3 text-sm font-semibold text-white disabled:opacity-50">
        Save
      </button>
      <button type="button" onClick={onDone} className="grid size-10 place-items-center rounded-md hover:bg-muted" aria-label="Keep the old name">
        <X className="size-4" />
      </button>
    </form>
  );
}

/** How many of a food to move: a tick for one, a stepper for several. */
function Picker({ item, value, onChange }: { item: OrderItem; value: number; onChange: (q: number) => void }) {
  if (item.qty === 1) {
    return (
      <button
        onClick={() => onChange(value ? 0 : 1)}
        aria-pressed={!!value}
        aria-label={`Move ${item.name}`}
        className={cn("grid size-11 shrink-0 place-items-center rounded-md border", value ? "border-ink bg-ink text-white" : "bg-card")}
      >
        {value ? <Check className="size-5" /> : null}
      </button>
    );
  }
  return (
    <span className={cn("flex shrink-0 items-center rounded-md border", value && "border-ink")}>
      <button disabled={!value} onClick={() => onChange(value - 1)} className="grid size-11 place-items-center disabled:opacity-30" aria-label={`Move one less ${item.name}`}>
        <Minus className="size-4" />
      </button>
      <span className="w-10 text-center font-semibold" aria-live="polite">
        {value}/{item.qty}
      </span>
      <button disabled={value === item.qty} onClick={() => onChange(value + 1)} className="grid size-11 place-items-center disabled:opacity-30" aria-label={`Move one more ${item.name}`}>
        <Plus className="size-4" />
      </button>
    </span>
  );
}

function MoveSheet({
  open,
  onClose,
  count,
  from,
  bills,
  wholeBill,
  busy,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  count: number;
  from: Order;
  bills: Order[];
  /** Everything is picked: it can only join another bill. */
  wholeBill: boolean;
  busy: boolean;
  onPick: (target: { toOrderId: number } | { newLabel: string }) => void;
}) {
  const [name, setName] = useState("");
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[85svh] max-w-xl gap-0 overflow-y-auto rounded-t-lg p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetTitle className="pr-8 font-display text-xl">
          Move {count} from {billName(from)}
        </SheetTitle>
        <SheetDescription className="mb-3 text-sm">The kitchen carries on as before; only the bill changes.</SheetDescription>
        {bills.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {bills.map((o) => (
              <li key={o.id}>
                <button disabled={busy} onClick={() => onPick({ toOrderId: o.id })} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left disabled:opacity-50">
                  <span className="truncate font-semibold">{billName(o)}</span>
                  {money(o.total)}
                </button>
              </li>
            ))}
          </ul>
        )}
        {wholeBill && bills.length === 0 && <p className="text-sm text-muted-foreground">That's the whole bill. Leave something on it to start a second one.</p>}
        {!wholeBill && (
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              onPick({ newLabel: name.trim() });
              setName("");
            }}
          >
            <label className="text-sm font-semibold" htmlFor="new-bill-name">
              {bills.length ? "Or onto a new bill" : "Onto a new bill"}
            </label>
            <div className="mt-2 flex gap-2">
              <input id="new-bill-name" value={name} maxLength={MAX_BILL_LABEL} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" className="h-11 min-w-0 flex-1 rounded-md border bg-card px-3" />
              <button disabled={busy} className="h-11 shrink-0 rounded-md bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50">
                New bill
              </button>
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

// ---- Adding foods to a bill ----

interface CartLine {
  menuItemId: number;
  qty: number;
  notes: string;
}

function AddFoods({ ws, menu, table, bill, go, refresh }: { ws: Workspace; menu: MenuItem[]; table: TableStatus; bill: Bill; go: Go; refresh: () => Promise<void> }) {
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const forNew = bill === "new";
  const target = forNew ? null : (table.orders.find((o) => o.id === bill) ?? (table.orders.length === 1 ? table.orders[0]! : null));
  // Several bills and none chosen (or the chosen one just closed): ask.
  const undecided = !forNew && !target && table.orders.length > 0;
  const where = forNew ? "a new bill" : target && table.orders.length > 1 ? billName(target) : "kitchen";

  const byId = useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  const visible = menu.filter((m) => m.isAvailable && (categoryId === "all" || m.categoryId === categoryId) && (!query || m.name.toLowerCase().includes(query.toLowerCase())));
  const count = cart.reduce((n, l) => n + l.qty, 0);
  const amount = cart.reduce((s, l) => s + (byId.get(l.menuItemId)?.price ?? 0) * l.qty, 0);
  const choose = (next: Bill) => go({ kind: "add", tableId: table.id, bill: next }, true);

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
      const res = await api<Order & { noCookCategories: string[] }>("/orders", {
        method: "POST",
        body: {
          type: "dine_in",
          tableId: table.id,
          orderId: target?.id ?? null,
          newBill: forNew,
          billLabel: forNew ? newName.trim() || null : null,
          items: cart.map((l) => ({ menuItemId: l.menuItemId, qty: l.qty, notes: l.notes || null })),
        },
      });
      toast.success(`Sent ${count} to the kitchen for ${tableMark(table.name, res.billLabel)}`);
      if (res.noCookCategories.length) {
        toast.warning(`No cook is assigned to ${res.noCookCategories.join(", ")}`, { description: "Tell your manager: those foods won't reach any cook.", duration: 12000 });
      }
      await refresh();
      go({ kind: "table", tableId: table.id, bill: res.id }, true);
    } catch (e) {
      toast.error((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl pb-28">
      <BackBar
        label={table.orders.length ? "Back to the table" : "Back to all tables"}
        onBack={() => go(table.orders.length ? { kind: "table", tableId: table.id, bill: target?.id ?? null } : { kind: "floor" })}
        title={table.orders.length ? `Add to table ${table.name}` : `New bill, table ${table.name}`}
      />
      {table.orders.length > 0 && <BillRail bills={table.orders} selected={target?.id ?? null} onSelect={choose} onNew={() => choose("new")} newSelected={forNew} />}
      {forNew && (
        <div className="px-4 pb-3">
          <input
            value={newName}
            maxLength={MAX_BILL_LABEL}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Name this bill (optional)"
            aria-label="New bill name, optional"
            className="h-11 w-full rounded-md border bg-card px-3 text-[15px]"
          />
        </div>
      )}

      <div className="relative mx-4 mt-1">
        <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input className="h-11 w-full rounded-md border bg-card pl-9 pr-3 text-[15px]" placeholder="Search foods" aria-label="Search foods" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="flex gap-1.5 overflow-x-auto px-4 py-3 [scrollbar-width:none]">
        {[{ id: "all" as const, name: "All", color: "" }, ...ws.categories].map((c) => (
          <button
            key={c.id}
            aria-pressed={categoryId === c.id}
            onClick={() => setCategoryId(c.id)}
            className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm", categoryId === c.id ? "border-ink bg-ink text-white" : "bg-card")}
          >
            {c.color && <span aria-hidden className="size-2 rounded-full" style={{ background: c.color }} />}
            {c.name}
          </button>
        ))}
      </div>

      <ul className="mx-4 divide-y rounded-lg border bg-card">
        {visible.map((m) => {
          const line = cart.find((l) => l.menuItemId === m.id);
          const qty = line?.qty ?? 0;
          return (
            <li key={m.id} className="px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{m.name}</span>
                  <span className="text-[13px] text-muted-foreground">
                    {money(m.price)}, {m.isVeg ? "veg" : "non-veg"}
                  </span>
                </span>
                {qty > 0 && (
                  <button onClick={() => setNoteFor(noteFor === m.id ? null : m.id)} className={cn("grid size-11 place-items-center rounded-md", line?.notes ? "text-ink" : "text-muted-foreground")} aria-label={`Cooking note for ${m.name}`}>
                    <StickyNote className="size-4" />
                  </button>
                )}
                {qty === 0 ? (
                  <button onClick={() => change(m.id, 1)} className="h-11 rounded-md border bg-card px-5 text-sm font-semibold">
                    Add
                  </button>
                ) : (
                  <span className="flex items-center rounded-md bg-ink text-white">
                    <button onClick={() => change(m.id, -1)} className="grid size-11 place-items-center" aria-label={`One less ${m.name}`}>
                      <Minus className="size-4" />
                    </button>
                    <span className="tabular w-6 text-center font-semibold">{qty}</span>
                    <button onClick={() => change(m.id, 1)} className="grid size-11 place-items-center" aria-label={`One more ${m.name}`}>
                      <Plus className="size-4" />
                    </button>
                  </span>
                )}
              </div>
              {noteFor === m.id && line ? (
                <input
                  autoFocus
                  className="mt-2 h-10 w-full rounded-md border bg-card px-3 text-sm"
                  placeholder="e.g. less spicy, no onion"
                  aria-label={`Note for ${m.name}`}
                  value={line.notes}
                  onChange={(e) => setCart((c) => c.map((l) => (l.menuItemId === m.id ? { ...l, notes: e.target.value } : l)))}
                  onKeyDown={(e) => e.key === "Enter" && setNoteFor(null)}
                />
              ) : (
                line?.notes && <p className="mt-1 text-[13px] text-muted-foreground">{line.notes}</p>
              )}
            </li>
          );
        })}
        {visible.length === 0 && <li className="px-4 py-10 text-center text-sm text-muted-foreground">No foods match.</li>}
      </ul>

      <BottomBar>
        <button onClick={send} disabled={busy || count === 0 || undecided} className={PRIMARY}>
          <span className="truncate">{undecided ? "Choose a bill above" : count === 0 ? "Add foods to send" : busy ? "Sending…" : `Send ${count} to ${where}`}</span>
          {count > 0 && !undecided && money(amount)}
        </button>
      </BottomBar>
    </div>
  );
}
