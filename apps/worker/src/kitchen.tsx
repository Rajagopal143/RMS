import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { api, subscribeRealtime, tableMark, type Order } from "@workspace/shared";
import { alertUser } from "./alerts";
import { speak, useRemoteButtons } from "./remote";
import { Topbar, useNow } from "./topbar";
import type { Workspace } from "./app";

const LATE_AFTER_MIN = 15;
/** How far across a card a swipe has to travel to count, as a share of its width. */
const SWIPE_SHARE = 0.4;

/** One order's share of a food: whose it is, and how many. */
interface Wanted {
  orderId: number;
  /** The table, or the order number for takeaway. */
  where: string;
  qty: number;
}

/** One line of one order, so any number of plates can be marked, oldest first. */
interface Plates {
  itemId: number;
  qty: number;
}

/** A food waiting to be cooked, with every order that wants it. */
interface Dish {
  key: string;
  name: string;
  /** Portions asked for differently are cooked differently, so they get their own line. */
  note: string | null;
  categoryId: number | null;
  /** Everything pending of this food. */
  qty: number;
  lines: Plates[];
  /** In the order they asked: the first is the one to cook for now. */
  orders: Wanted[];
  /** When the longest-waiting portion was ordered. */
  since: number;
}

/** What marking this many plates means: whole lines, oldest first, and perhaps part of the next. */
function take(lines: Plates[], count: number) {
  const itemIds: number[] = [];
  let part: Plates | undefined;
  let left = count;
  for (const line of lines) {
    if (left <= 0) break;
    if (line.qty <= left) itemIds.push(line.itemId);
    else part = { itemId: line.itemId, qty: left };
    left -= line.qty;
  }
  return { itemIds, part };
}

/**
 * The foods in the order they were asked for. Everything pending of a food, from all of this cook's
 * orders, sits on one line at the place of its oldest portion, so they can be cooked together. Once
 * that portion is made, the line moves back to where the next one was asked for.
 */
function toDishes(queue: Order[]): Dish[] {
  const lines = queue
    .flatMap((order) => order.items.map((item) => ({ item, order, at: new Date(item.createdAt).getTime() })))
    .sort((a, b) => a.at - b.at || a.item.id - b.item.id);
  const dishes = new Map<string, Dish>();
  for (const { item, order, at } of lines) {
    const note = [item.notes, order.notes].filter(Boolean).join(", ") || null;
    const key = JSON.stringify([item.categoryId, item.name, note?.trim().toLowerCase() ?? ""]);
    let dish = dishes.get(key);
    if (!dish) {
      dish = { key, name: item.name, note, categoryId: item.categoryId, qty: 0, lines: [], orders: [], since: at };
      dishes.set(key, dish);
    }
    dish.qty += item.qty;
    dish.lines.push({ itemId: item.id, qty: item.qty });
    const mine = dish.orders.find((o) => o.orderId === order.id);
    if (mine) mine.qty += item.qty;
    else dish.orders.push({ orderId: order.id, where: order.tableNo ? tableMark(order.tableNo, order.billLabel) : `Takeaway #${order.orderNo}`, qty: item.qty });
  }
  // A map keeps the order foods were first asked for.
  return [...dishes.values()];
}

/**
 * The pass: the foods this cook has to make, in the order asked for, each with its tables in small.
 * The big number is what the first of those orders wants. Swiping or tapping Finish marks that many;
 * the numbers underneath mark any count made at once. A headphone or keypad finishes the top one.
 * Cooks see their own categories; managers pass the one category they're viewing.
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
  const [queue, setQueue] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  /** What this screen marked cooked, newest last, so it can be brought back. */
  const [cooked, setCooked] = useState<{ name: string; itemIds: number[] }[]>([]);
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
      setQueue(list);
      // Alert on portions we haven't seen, whether a new bill or foods added to an open one.
      const items = list.flatMap((o) => o.items.map((i) => ({ ...i, orderNo: o.orderNo })));
      if (seen.current) {
        const arrived = items.filter((i) => !seen.current!.has(i.id));
        if (arrived.length > 0) {
          alertUser(`New food to cook · #${arrived[0]!.orderNo}`, arrived.map((i) => `${i.qty} × ${i.name}`).join(", "));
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

  /** Marks `count` plates of a food cooked, from the lines as the cook saw them. */
  async function finish(dish: Dish, lines: Plates[], count: number) {
    setBusy((b) => new Set(b).add(dish.key));
    try {
      const done = await api<{ itemIds: number[] }>("/kitchen/done", { method: "POST", body: take(lines, count) });
      setCooked((c) => [...c.slice(-19), { name: `${count} ${dish.name}`, itemIds: done.itemIds }]);
      await load();
      return true;
    } catch (e) {
      await load();
      setError((e as Error).message);
      return false;
    } finally {
      setBusy((b) => {
        const n = new Set(b);
        n.delete(dish.key);
        return n;
      });
    }
  }

  /** Brings back what was marked cooked last. */
  async function undo() {
    const last = cooked.at(-1);
    if (!last) return speak("Nothing to bring back");
    setCooked((c) => c.slice(0, -1));
    try {
      await api("/kitchen/undo", { method: "POST", body: { itemIds: last.itemIds } });
      await load();
      speak(`Brought back ${last.name}`);
    } catch (e) {
      await load();
      setError((e as Error).message);
      speak((e as Error).message);
    }
  }

  const dishes = toDishes(queue ?? []);
  const portions = dishes.reduce((n, d) => n + d.qty, 0);
  /** The food a button press finishes: the longest-waiting one. */
  const next = dishes.find((d) => !busy.has(d.key));

  useRemoteButtons({
    press: async () => {
      // One at a time, so a bouncing button can't clear the rail.
      if (busy.size > 0) return;
      if (!next) return speak("Nothing to cook");
      const count = next.orders[0]!.qty;
      const left = next.qty - count;
      const after = dishes.find((d) => d !== next);
      if (await finish(next, next.lines, count)) {
        speak(`Finished ${count} ${next.name}. ${left ? `${left} more pending` : after ? `Next, ${after.orders[0]!.qty} ${after.name}` : "Nothing else waiting"}`);
      }
    },
    back: () => void undo(),
  });

  return (
    <div className="min-h-svh bg-[#1d2126]" style={{ ["--ticket-accent" as string]: color }}>
      <Topbar ws={ws} title={title} color={color} live={live} count={queue ? `${portions} to cook` : ""} switcher={switcher} />
      {error && <p className="bg-chili px-5 py-2 text-sm text-white">{error}</p>}

      {/* The rail the tickets hang from. */}
      <div className="h-2.5 bg-gradient-to-b from-[#b9bec4] to-[#6b7178] shadow-[0_3px_6px_rgb(0_0_0/0.5)]" />

      {queue && dishes.length === 0 && (
        <div className="grid place-items-center px-6 py-24 text-center text-white/70">
          <p className="font-display text-4xl font-semibold text-white">Rail's clear</p>
          <p className="mt-2 max-w-sm">Your foods appear here the moment a waiter sends them or a bill is made.</p>
          <p className="mt-6 max-w-sm rounded-md bg-white/5 px-4 py-3 text-sm">
            Signed in as <b className="text-white">{ws.user.name}</b>
            {ws.user.restaurant?.name && ` at ${ws.user.restaurant.name}`}.<br />
            Cooking: <b className="text-white">{watching || "no categories"}</b>.
            {!categoryId && " Only foods in these categories show here. Wrong list? Ask your manager to update your login."}
            {!live && <><br /><span className="text-chili">Not connected. Check the server address and Wi-Fi.</span></>}
          </p>
        </div>
      )}

      {/* Clipped sideways so a card swiped away never makes the page scroll. */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] items-start gap-x-5 gap-y-8 overflow-x-clip px-4 pb-10 pt-6 sm:px-5">
        {dishes.map((d) => (
          <DishCard
            key={d.key}
            dish={d}
            minutes={Math.max(0, Math.floor((now - d.since) / 60000))}
            dot={multiCategory ? categoryColor(d.categoryId) : null}
            fresh={d.lines.some((l) => fresh.has(l.itemId))}
            busy={busy.has(d.key)}
            onMake={(lines, count) => void finish(d, lines, count)}
          />
        ))}
      </div>
    </div>
  );
}

function DishCard({
  dish,
  minutes,
  dot,
  fresh,
  busy,
  onMake,
}: {
  dish: Dish;
  minutes: number;
  dot: string | null;
  fresh: boolean;
  busy: boolean;
  onMake: (lines: Plates[], count: number) => void;
}) {
  const [drag, setDrag] = useState(0);
  /** Which way the card leaves; 0 while it stays because only some of it was made. */
  const [away, setAway] = useState(1);
  const now = dish.orders[0]!.qty;
  // Noted when the finger goes down: anything ordered mid-swipe stays to be cooked.
  const touch = useRef<{ id: number; x: number; y: number; across: boolean; lines: Plates[]; count: number; all: boolean } | null>(null);

  function make(count: number, lines = dish.lines, all = count >= dish.qty, direction = 1) {
    setAway(all ? direction : 0);
    onMake(lines, count);
  }

  function down(e: PointerEvent) {
    if (busy || e.button !== 0 || touch.current) return;
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, across: false, lines: [...dish.lines], count: now, all: now >= dish.qty };
  }

  function move(e: PointerEvent) {
    const t = touch.current;
    if (!t || t.id !== e.pointerId) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    if (!t.across) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      // Mostly up or down: they're scrolling the list.
      if (Math.abs(dy) >= Math.abs(dx)) {
        touch.current = null;
        return;
      }
      t.across = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDrag(dx);
  }

  function up(e: PointerEvent<HTMLDivElement>) {
    const t = touch.current;
    if (!t || t.id !== e.pointerId) return;
    touch.current = null;
    if (!t.across) return;
    const dx = e.clientX - t.x;
    setDrag(0);
    if (Math.abs(dx) < e.currentTarget.offsetWidth * SWIPE_SHARE) return;
    make(t.count, t.lines, t.all, Math.sign(dx));
  }

  function cancel() {
    touch.current = null;
    setDrag(0);
  }

  const late = minutes >= LATE_AFTER_MIN;

  return (
    <div className={cn("ticket-clip relative", fresh && "ticket-new")}>
      {/* Shows from behind the card as it's dragged. */}
      {(drag !== 0 || (busy && away !== 0)) && (
        <div aria-hidden className={cn("absolute inset-0 flex items-center gap-2 rounded-md bg-basil px-5 text-xl font-semibold text-white", drag < 0 || (busy && away < 0) ? "justify-end" : "justify-start")}>
          <Check className="size-6" /> Finish
        </div>
      )}
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        className={cn("relative touch-pan-y select-none", drag === 0 && "transition-transform duration-200 motion-reduce:transition-none")}
        style={{ transform: busy && away ? `translateX(${away * 110}%)` : drag ? `translateX(${drag}px)` : undefined }}
      >
        <article className="ticket px-4 pt-4">
          <div className="flex items-start gap-4">
            <p className="min-w-14 text-5xl font-bold leading-none">
              {now}
              <span className="text-2xl">×</span>
            </p>
            <div className="min-w-0 flex-1">
              <h2 className="break-words font-sans text-2xl font-semibold leading-7">
                {dot && <span aria-hidden className="mr-2 inline-block size-3 rounded-full" style={{ background: dot }} />}
                {dish.name}
              </h2>
              {dish.note && <p className="mt-1 break-words text-base font-semibold text-chili">› {dish.note}</p>}
              <ul className="mt-1.5 flex flex-wrap gap-1 text-xs" aria-label="For">
                {dish.orders.map((o, i) => (
                  // The first, in ink, is whose plates the big number is.
                  <li key={o.orderId} className={cn("rounded border px-1.5 py-0.5", i === 0 ? "border-ink bg-ink text-white" : "bg-steel/60")}>
                    {o.where}
                    {dish.orders.length > 1 && <b> ×{o.qty}</b>}
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-sm">
                <span className={cn("rounded", late ? "bg-chili px-1.5 py-0.5 font-semibold text-white" : "text-muted-foreground")}>
                  {dish.orders.length > 1 ? `${dish.orders.length} orders waiting · ` : "Waiting "}
                  {minutes} min
                </span>
              </p>
            </div>
          </div>
          <button
            onClick={() => make(now)}
            disabled={busy}
            aria-label={`Finish ${now} ${dish.name}`}
            className="mb-2 mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-md bg-basil font-sans text-lg font-semibold text-white active:brightness-90 disabled:opacity-60"
          >
            <Check className="size-5" /> Finish {dish.qty > now && now}
          </button>
          {dish.qty > 1 && (
            <div className="mb-2 border-t border-dashed pt-2 font-sans">
              <p className="flex items-baseline justify-between text-sm">
                <span className="text-muted-foreground">How many made?</span>
                <span>
                  Total pending <b className="tabular text-lg">{dish.qty}</b>
                </span>
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={`Mark ${dish.name} made`}>
                {Array.from({ length: Math.min(dish.qty, 6) }, (_, i) => i + 1).map((n) => (
                  <button key={n} onClick={() => make(n)} disabled={busy} aria-label={`${n} ${dish.name} made`} className="tabular h-11 min-w-11 rounded-md border bg-card text-lg font-semibold active:bg-basil active:text-white disabled:opacity-50">
                    {n}
                  </button>
                ))}
                {dish.qty > 6 && (
                  <button onClick={() => make(dish.qty)} disabled={busy} className="h-11 rounded-md border bg-card px-3 text-sm font-semibold disabled:opacity-50">
                    All {dish.qty}
                  </button>
                )}
              </div>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
