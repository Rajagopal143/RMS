import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, MapPin, PackageCheck, Phone, StickyNote, Timer } from "lucide-react";
import { AnimatePresence, motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { api, ORDER_TYPE_LABEL, subscribeRealtime, type Order } from "@workspace/shared";
import { alertUser } from "./alerts";
import { ErrorBar, Topbar } from "./topbar";
import { useNow } from "./use-now";
import type { Workspace } from "./app";

/** Orders arrive here when every cook has finished. Check items into the bag, then hand over. */
export function PackingScreen({ ws, switcher }: { ws: Workspace; switcher?: ReactNode }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [packed, setPacked] = useState<Record<number, Set<number>>>({});
  const readyIds = useRef<Set<number> | null>(null);
  const now = useNow();

  const load = useCallback(async () => {
    try {
      const list = await api<Order[]>("/packing/queue");
      setError(null);
      setOrders(list);
      const ready = list.filter((o) => o.status === "packing");
      if (readyIds.current) {
        const arrived = ready.filter((o) => !readyIds.current!.has(o.id));
        if (arrived.length > 0) {
          alertUser(`Order #${arrived[0]!.orderNo} ready to pack`, arrived[0]!.items.map((i) => `${i.qty} × ${i.name}`).join(", "));
        }
      }
      readyIds.current = new Set(ready.map((o) => o.id));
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

  function toggle(orderId: number, itemId: number) {
    setPacked((p) => {
      const set = new Set(p[orderId]);
      if (set.has(itemId)) set.delete(itemId);
      else set.add(itemId);
      return { ...p, [orderId]: set };
    });
  }

  async function handOver(order: Order) {
    setOrders((os) => os?.filter((o) => o.id !== order.id) ?? null);
    try {
      await api(`/packing/orders/${order.id}/complete`, { method: "POST" });
    } catch (e) {
      setError((e as Error).message);
    }
    void load();
  }

  const categoryOf = (id: number | null) => ws.categories.find((c) => c.id === id);
  const ready = orders?.filter((o) => o.status === "packing") ?? [];
  const inKitchen = orders?.filter((o) => o.status !== "packing") ?? [];

  return (
    <div className="navy-ground min-h-svh bg-fixed">
      <Topbar ws={ws} title="Packing" color="#2dd4bf" live={live} count={orders ? `${ready.length} ready · ${inKitchen.length} cooking` : ""} switcher={switcher} />
      {error && <ErrorBar>{error}</ErrorBar>}

      <div className="grid gap-8 p-4 pb-12 sm:p-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <h2 className="mb-4 text-lg font-semibold text-white">Ready to pack</h2>
          {!orders && !error && <div className="h-64 max-w-sm animate-pulse rounded-2xl bg-white/8" role="status" aria-label="Loading orders" />}
          {orders && ready.length === 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/5 px-6 py-16 text-center text-white/75">
              <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-white/8 text-teal-bright">
                <PackageCheck className="size-6" />
              </span>
              <p className="text-xl font-semibold text-white">Nothing to pack</p>
              <p className="mt-1 text-sm">Orders land here as soon as every cook marks them done.</p>
            </div>
          )}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] items-start gap-5">
            <AnimatePresence initial={false} mode="popLayout">
            {ready.map((o) => {
              const checked = packed[o.id] ?? new Set<number>();
              const allChecked = o.items.every((i) => checked.has(i.id));
              const waited = Math.max(0, Math.floor((now - new Date(o.createdAt).getTime()) / 60000));
              return (
                <motion.article key={o.id} layout="position" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} className="ticket px-4 pt-3.5" style={{ ["--ticket-accent" as string]: o.type === "delivery" ? "var(--color-royal)" : "var(--color-teal)" }}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-3xl font-bold">#{o.orderNo}</h3>
                    <span className="tabular inline-flex items-center gap-1 rounded-full bg-mist px-2.5 py-1 text-sm font-semibold">
                      <Timer className="size-3.5" /> {waited} min
                    </span>
                  </div>
                  <p className="text-sm font-semibold">
                    {ORDER_TYPE_LABEL[o.type]}
                    {o.tableNo && ` · Table ${o.tableNo}`}
                  </p>
                  {o.customerName && <p className="text-sm">{o.customerName}</p>}
                  {o.type === "delivery" && o.customerAddress && (
                    <p className="mt-1 flex gap-1.5 text-sm">
                      <MapPin className="mt-0.5 size-3.5 shrink-0" /> {o.customerAddress}
                    </p>
                  )}
                  {o.customerPhone && (
                    <p className="flex items-center gap-1.5 text-sm">
                      <Phone className="size-3.5" />
                      <a href={`tel:${o.customerPhone}`} className="underline-offset-4 hover:underline">
                        {o.customerPhone}
                      </a>
                    </p>
                  )}
                  {o.notes && (
                    <p className="mt-2 flex gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-warning-ink">
                      <StickyNote className="mt-0.5 size-4 shrink-0" /> {o.notes}
                    </p>
                  )}
                  <hr className="ticket-rule my-3" />
                  <ul className="space-y-1">
                    {o.items.map((i) => {
                      const on = checked.has(i.id);
                      const category = categoryOf(i.categoryId);
                      return (
                        <li key={i.id}>
                          <button role="checkbox" aria-checked={on} onClick={() => toggle(o.id, i.id)} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-muted">
                            <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors", on ? "border-success bg-success text-white" : "border-input")}>
                              {on && <Check className="size-4" />}
                            </span>
                            <span className={cn("flex-1 py-1 text-base", on && "text-muted-foreground line-through")}>
                              {i.qty} × {i.name}
                            </span>
                            {category && <span className="size-2 rounded-full" style={{ background: category.color }} title={category.name} />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <button
                    onClick={() => handOver(o)}
                    disabled={!allChecked}
                    className="mt-3 mb-2 min-h-12 w-full rounded-lg bg-success-ink text-base font-semibold text-white transition hover:bg-[#075f41] active:scale-[0.98] disabled:bg-mist disabled:text-muted-foreground"
                  >
                    {allChecked ? "Packed & handed over" : `Check ${o.items.length - checked.size} more`}
                  </button>
                </motion.article>
              );
            })}
            </AnimatePresence>
          </div>
        </section>

        <aside>
          <h2 className="mb-4 text-lg font-semibold text-white">Still in the kitchen</h2>
          <div className="space-y-2">
            {inKitchen.length === 0 && <p className="text-sm text-white/70">Nothing cooking right now.</p>}
            {inKitchen.map((o) => {
              const done = o.items.filter((i) => i.status === "done").length;
              return (
                <div key={o.id} className="rounded-xl border border-white/10 bg-white/6 px-4 py-3 text-white">
                  <div className="flex items-baseline justify-between">
                    <span className="tabular font-bold">#{o.orderNo}</span>
                    <span className="text-xs text-white/75">
                      {ORDER_TYPE_LABEL[o.type]} · {done}/{o.items.length} done
                    </span>
                  </div>
                  <div className="mt-2 flex gap-1">
                    {o.items.map((i) => (
                      <span
                        key={i.id}
                        title={`${i.name}: ${i.status}`}
                        className={cn("h-1.5 flex-1 rounded-full", i.status === "pending" && "opacity-25")}
                        style={{ background: i.status === "done" ? "var(--color-teal-bright)" : (categoryOf(i.categoryId)?.color ?? "#9aa0a6") }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
