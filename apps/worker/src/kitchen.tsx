import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChefHat, Flame, Play, StickyNote, Timer } from "lucide-react";
import { AnimatePresence, motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { api, ORDER_TYPE_LABEL, subscribeRealtime, type Order, type OrderItem } from "@workspace/shared";
import { alertUser } from "./alerts";
import { ErrorBar, Topbar } from "./topbar";
import { useNow } from "./use-now";
import type { Workspace } from "./app";

const LATE_AFTER_MIN = 15;

/**
 * The pass: tickets with this cook's foods hang on a rail, oldest bill first.
 * Cooks see their own categories; managers pass the one category they're viewing.
 * Each food goes Start → In progress → Done; done foods leave the rail.
 */
export function KitchenScreen({
  ws,
  title,
  color,
  categoryId,
  switcher,
}: {
  ws: Workspace;
  title: string;
  color: string;
  categoryId?: number;
  switcher?: ReactNode;
}) {
  const [tickets, setTickets] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const seen = useRef<Set<number> | null>(null);
  const now = useNow();

  const query = categoryId ? `?categoryId=${categoryId}` : "";
  const multiCategory = !categoryId && ws.user.categoryIds.length > 1;
  const categoryColor = (id: number | null) => ws.categories.find((c) => c.id === id)?.color ?? "#9aa0a6";
  const watching = ws.categories
    .filter((c) => (categoryId ? c.id === categoryId : ws.user.categoryIds.includes(c.id)))
    .map((c) => c.name)
    .join(", ");

  const load = useCallback(async () => {
    try {
      const list = await api<Order[]>(`/kitchen/queue${query}`);
      setError(null);
      setTickets(list);
      // Alert on foods we haven't seen, whether a new bill or items added to a table's order.
      const items = list.flatMap((t) => t.items.map((i) => ({ ...i, ticket: t })));
      if (seen.current) {
        const arrived = items.filter((i) => !seen.current!.has(i.id));
        if (arrived.length > 0) {
          const first = arrived[0]!.ticket;
          const where = first.tableNo ? `Table ${first.tableNo}` : ORDER_TYPE_LABEL[first.type];
          alertUser(`New order #${first.orderNo} · ${where}`, arrived.map((i) => `${i.qty} × ${i.name}`).join(", "));
          setFresh(new Set(arrived.map((i) => i.id)));
        }
      }
      seen.current = new Set(items.map((i) => i.id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [query]);

  useEffect(() => {
    void load();
    const unsubscribe = subscribeRealtime(() => void load(), setLive);
    // Safety net if the live connection drops without us noticing.
    const safety = setInterval(() => void load(), 15_000);
    return () => {
      unsubscribe();
      clearInterval(safety);
    };
  }, [load]);

  async function advance(item: OrderItem) {
    const next = item.status === "pending" ? "cooking" : "done";
    setBusy((b) => new Set(b).add(item.id));
    try {
      await api(`/kitchen/items/${item.id}`, { method: "PATCH", body: { status: next } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy((b) => {
        const n = new Set(b);
        n.delete(item.id);
        return n;
      });
    }
    void load();
  }

  const dishes = tickets?.reduce((n, t) => n + t.items.reduce((q, i) => q + i.qty, 0), 0) ?? 0;

  // How many of each food are waiting across all tickets, so a cook can batch them.
  const batch = new Map<string, number>();
  for (const i of tickets?.flatMap((t) => t.items) ?? []) batch.set(i.name, (batch.get(i.name) ?? 0) + i.qty);

  return (
    <div className="navy-ground min-h-svh bg-fixed" style={{ ["--ticket-accent" as string]: color }}>
      <Topbar ws={ws} title={title} color={color} live={live} count={tickets ? `${tickets.length} ${tickets.length === 1 ? "ticket" : "tickets"} · ${dishes} to cook` : ""} switcher={switcher} />
      {error && <ErrorBar>{error}</ErrorBar>}

      {!tickets && !error && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-5 p-4 sm:p-6" role="status" aria-label="Loading tickets">
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-64 animate-pulse rounded-2xl bg-white/8" />
          ))}
        </div>
      )}

      {batch.size > 1 && (
        <ul aria-label="Total to cook" className="scrollbar-none flex gap-2 overflow-x-auto px-4 pt-4 sm:px-6">
          {[...batch]
            .sort((a, b) => b[1] - a[1])
            .map(([name, qty]) => (
              <li key={name} className="shrink-0 rounded-full border border-white/12 bg-white/6 px-3.5 py-1.5 text-sm text-white/85">
                <b className="tabular mr-1 text-white">{qty}×</b> {name}
              </li>
            ))}
        </ul>
      )}

      {tickets && tickets.length === 0 && (
        <div className="grid place-items-center px-6 py-20 text-center text-white/75">
          <span className="mb-5 grid size-16 place-items-center rounded-2xl border border-white/10 bg-white/8 text-teal-bright">
            <ChefHat className="size-7" />
          </span>
          <p className="text-3xl font-bold text-white">All caught up</p>
          <p className="mt-2 max-w-sm">Your foods appear here the moment a waiter sends them or a bill is made.</p>
          <p className="mt-6 max-w-md rounded-xl border border-white/10 bg-white/5 px-5 py-4 text-sm leading-6">
            Signed in as <b className="text-white">{ws.user.email}</b>
            {ws.user.restaurant?.name && ` at ${ws.user.restaurant.name}`}.<br />
            Cooking: <b className="text-white">{watching || "no categories"}</b>.
            {!categoryId && " Only foods in these categories show here. Wrong list? Ask your manager to update your login."}
            {!live && (
              <>
                <br />
                <span className="font-semibold text-[#ffb4b9]">Not connected. Check the server address and Wi-Fi.</span>
              </>
            )}
          </p>
        </div>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] items-start gap-5 p-4 pb-12 sm:p-6">
        <AnimatePresence initial={false} mode="popLayout">
          {tickets?.map((t, index) => {
            const minutes = Math.max(0, Math.floor((now - new Date(t.createdAt).getTime()) / 60000));
            const late = minutes >= LATE_AFTER_MIN;
            return (
              <motion.article key={t.id} layout="position" exit={{ opacity: 0, scale: 0.96 }} className="ticket px-4 pt-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="truncate text-2xl font-bold">{t.tableNo ? `Table ${t.tableNo}` : `#${t.orderNo}`}</h2>
                  <span className={cn("tabular inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold", late ? "bg-danger text-white" : "bg-mist text-foreground")}>
                    <Timer className="size-3.5" /> {minutes} min
                  </span>
                </div>
                <div className="mt-0.5 flex min-h-6 items-center justify-between text-sm text-muted-foreground">
                  <span>
                    {ORDER_TYPE_LABEL[t.type]} · #{t.orderNo}
                  </span>
                  {index === 0 && <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs font-semibold text-white">Next up</span>}
                </div>
                {t.notes && (
                  <p className="mt-2 flex gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-warning-ink">
                    <StickyNote className="mt-0.5 size-4 shrink-0" /> {t.notes}
                  </p>
                )}
                <hr className="ticket-rule my-3" />
                <ul className="space-y-2.5 pb-2">
                  {t.items.map((i) => {
                    const cooking = i.status === "cooking";
                    return (
                      <li
                        key={i.id}
                        className={cn("rounded-xl border-2 p-3 transition-colors", cooking ? "border-warning bg-warning-soft" : "border-transparent bg-muted", fresh.has(i.id) && "ticket-new")}
                      >
                        <div className="flex items-start gap-2.5">
                          {multiCategory && <span className="mt-2 size-2.5 shrink-0 rounded-full" style={{ background: categoryColor(i.categoryId) }} />}
                          <span className="tabular text-xl leading-6 font-bold">{i.qty}×</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-base leading-6 font-semibold">{i.name}</span>
                            {i.notes && <span className="block text-sm font-semibold text-danger-ink">{i.notes}</span>}
                            {i.round > 1 && <span className="text-xs font-medium text-muted-foreground">Added in round {i.round}</span>}
                          </span>
                        </div>
                        <div className="mt-3 flex items-center gap-2">
                          {cooking && (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-warning-ink">
                              <Flame className="size-4" /> In progress
                            </span>
                          )}
                          <button
                            onClick={() => advance(i)}
                            disabled={busy.has(i.id)}
                            aria-label={`${cooking ? "Done" : "Start"}: ${i.qty} ${i.name}`}
                            className={cn(
                              "ml-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold text-white transition active:scale-[0.97] disabled:opacity-50",
                              cooking ? "bg-success-ink hover:bg-[#075f41]" : "bg-royal hover:bg-royal-strong",
                            )}
                          >
                            {cooking ? <Check className="size-4" /> : <Play className="size-3.5 fill-current" />}
                            {cooking ? "Done" : "Start"}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
