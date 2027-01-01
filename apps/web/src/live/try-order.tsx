import { useReducer, useRef, useState } from "react";
import { BellRing, Check, ChefHat, Flame, Minus, Play, Plus, ReceiptText, RotateCcw, Send, TrendingUp, Utensils } from "lucide-react";
import { VegMark } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { AnimatePresence, CountUp, motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { money, moneyWhole, PAYMENT_MODES, type Order, type OrderItem, type PaymentMode } from "@workspace/shared";
import { FIRST_ORDER_NO, makeItem, makeOrder, MENU, STATIONS } from "./demo";

interface State {
  no: number;
  cart: Record<number, number>;
  items: OrderItem[];
  adding: boolean;
  closed: Order[];
}
type Action =
  | { type: "qty"; id: number; by: number }
  | { type: "send" }
  | { type: "advance"; id: number }
  | { type: "cookAll" }
  | { type: "serve" }
  | { type: "add"; on: boolean }
  | { type: "settle"; mode: PaymentMode }
  | { type: "reset" };

const START: State = { no: FIRST_ORDER_NO, cart: { 1: 2, 4: 3, 5: 1 }, items: [], adding: true, closed: [] };
const inKitchen = (i: OrderItem) => i.status === "pending" || i.status === "cooking";

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "qty":
      return { ...s, cart: { ...s.cart, [a.id]: Math.min(9, Math.max(0, (s.cart[a.id] ?? 0) + a.by)) } };
    case "send": {
      const round = s.items.reduce((n, i) => Math.max(n, i.round), 0) + 1;
      const added = MENU.filter((m) => s.cart[m.id]).map((m) => makeItem(m, s.cart[m.id]!, round * 100 + m.id, round));
      return { ...s, cart: {}, items: [...s.items, ...added], adding: false };
    }
    case "advance":
      return { ...s, items: s.items.map((i) => (i.id === a.id && inKitchen(i) ? { ...i, status: i.status === "pending" ? "cooking" : "done" } : i)) };
    case "cookAll":
      return { ...s, items: s.items.map((i) => (inKitchen(i) ? { ...i, status: "done" } : i)) };
    case "serve":
      return { ...s, items: s.items.map((i) => (i.status === "done" ? { ...i, status: "served" } : i)) };
    case "add":
      return { ...s, adding: a.on, cart: {} };
    case "settle": {
      const items = s.items.map((i) => ({ ...i, status: "served" as const }));
      const order = makeOrder(s.no, items, { status: "completed", paymentMode: a.mode, completedAt: new Date().toISOString() });
      return { no: s.no + 1, cart: {}, items: [], adding: true, closed: [...s.closed, order] };
    }
    case "reset":
      return START;
  }
}

type Screen = "waiter" | "kitchen" | "counter";
const SCREENS: { id: Screen; label: string }[] = [
  { id: "waiter", label: "Waiter" },
  { id: "kitchen", label: "Kitchen" },
  { id: "counter", label: "Counter" },
];
const STATUS: Record<OrderItem["status"], { label: string; className: string }> = {
  pending: { label: "Waiting", className: "text-muted-foreground" },
  cooking: { label: "Cooking", className: "text-warning-ink" },
  done: { label: "Ready", className: "text-success-ink" },
  served: { label: "Served", className: "text-royal-strong" },
};

function Panel({ id, title, who, active, children }: { id: Screen; title: string; who: string; active: Screen; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={cn("min-w-0 flex-col", active === id ? "flex" : "hidden xl:flex", id !== "kitchen" && "max-xl:mx-auto max-xl:w-full max-xl:max-w-md")}>
      <h3 className="mb-3 flex items-baseline justify-between gap-3 max-xl:sr-only">
        <span className="text-lg font-bold">{title}</span>
        <span className="text-sm font-normal text-muted-foreground">{who}</span>
      </h3>
      {children}
    </section>
  );
}

/** One order, taken, cooked, served and settled by the visitor. Follows the same rules as the app. */
export function TryOrder() {
  const [s, dispatch] = useReducer(reducer, START);
  const [screen, setScreen] = useState<Screen>("waiter");
  const [mode, setMode] = useState<PaymentMode>("upi");

  const top = useRef<HTMLDivElement>(null);

  /** On a phone one screen shows at a time, so hand over to the next and bring its top into view. */
  function show(next: Screen) {
    setScreen(next);
    if (!window.matchMedia("(min-width: 80rem)").matches) top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const cartQty = Object.values(s.cart).reduce((a, b) => a + b, 0);
  const cartTotal = MENU.reduce((sum, m) => sum + m.price * (s.cart[m.id] ?? 0), 0);
  const waiting = s.items.filter(inKitchen);
  const ready = s.items.filter((i) => i.status === "done");
  const total = s.items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const last = s.closed.at(-1);
  const sales = s.closed.reduce((sum, o) => sum + o.total, 0);
  const sold = new Map<string, number>();
  for (const i of s.closed.flatMap((o) => o.items)) sold.set(i.name, (sold.get(i.name) ?? 0) + i.qty);
  const best = [...sold].sort((a, b) => b[1] - a[1])[0];

  const badge: Record<Screen, number> = { waiter: ready.length, kitchen: waiting.length, counter: s.items.length && !waiting.length ? 1 : 0 };

  function send() {
    dispatch({ type: "send" });
    show("kitchen");
  }
  function cook(item?: OrderItem) {
    dispatch(item ? { type: "advance", id: item.id } : { type: "cookAll" });
    if (!item || (waiting.length === 1 && item.status === "cooking")) show("waiter");
  }
  function serve() {
    dispatch({ type: "serve" });
    if (!waiting.length) show("counter");
  }
  function settle() {
    dispatch({ type: "settle", mode });
  }

  return (
    <div ref={top} className="product">
      <div role="group" aria-label="Choose a screen" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-card xl:hidden">
        {SCREENS.map((x) => (
          <button
            key={x.id}
            aria-pressed={screen === x.id}
            onClick={() => setScreen(x.id)}
            className={cn("flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold", screen === x.id ? "bg-brand text-white" : "text-muted-foreground")}
          >
            {x.label}
            {badge[x.id] > 0 && <span className="tabular grid size-5 place-items-center rounded-full bg-sky text-xs text-ink">{badge[x.id]}</span>}
          </button>
        ))}
      </div>

      <div className="grid gap-6 xl:h-[38rem] xl:grid-cols-[20rem_minmax(0,1fr)_21rem]">
        <Panel id="waiter" title="Waiter's phone" who="Suresh" active={screen}>
          <div className="flex min-h-[31rem] flex-1 flex-col overflow-hidden rounded-[2rem] border-6 border-ink bg-card shadow-lift xl:min-h-0">
            <div className="flex items-center justify-between bg-brand px-4 py-3 text-white">
              <span className="text-lg font-bold">Table T5</span>
              <span className="text-sm text-white/75">{s.items.length ? `#${s.no}` : "Free"}</span>
            </div>
            {s.adding ? (
              <>
                <ul className="scroll-thin min-h-0 flex-1 divide-y overflow-y-auto px-4">
                  {MENU.map((m) => {
                    const qty = s.cart[m.id] ?? 0;
                    return (
                      <li key={m.id} className="flex items-center gap-2.5 py-1.5">
                        <VegMark veg={m.isVeg} />
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="block truncate font-semibold">{m.name}</span>
                          <span className="tabular text-muted-foreground">{moneyWhole(m.price)}</span>
                        </span>
                        {qty > 0 && (
                          <>
                            <button onClick={() => dispatch({ type: "qty", id: m.id, by: -1 })} aria-label={`One less ${m.name}`} className="grid size-11 place-items-center rounded-lg text-royal hover:bg-accent">
                              <Minus className="size-4" />
                            </button>
                            <span className="tabular w-3 text-center font-bold">{qty}</span>
                          </>
                        )}
                        <button onClick={() => dispatch({ type: "qty", id: m.id, by: 1 })} aria-label={`Add ${m.name}`} className="grid size-11 place-items-center rounded-lg text-royal hover:bg-accent">
                          <Plus className="size-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex gap-2 border-t p-3">
                  {s.items.length > 0 && (
                    <Button variant="outline" className="h-12 sm:h-12" onClick={() => dispatch({ type: "add", on: false })}>
                      Back
                    </Button>
                  )}
                  <Button className="h-12 flex-1 sm:h-12" disabled={!cartQty} onClick={send}>
                    <Send /> {cartQty ? `Send to kitchen · ${moneyWhole(cartTotal)}` : "Tap + to add food"}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <ul className="scroll-thin min-h-0 flex-1 divide-y overflow-y-auto px-4">
                  {s.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 py-3 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                          {i.qty} × {i.name}
                        </span>
                        {i.round > 1 && <span className="text-muted-foreground">Round {i.round}</span>}
                      </span>
                      <span className={cn("font-semibold", STATUS[i.status].className)}>{STATUS[i.status].label}</span>
                    </li>
                  ))}
                </ul>
                <div className="grid gap-2 border-t p-3">
                  {ready.length > 0 ? (
                    <Button className="h-12 bg-success-ink hover:bg-[#08573f] sm:h-12" onClick={serve}>
                      <BellRing /> Serve {ready.reduce((n, i) => n + i.qty, 0)} ready
                    </Button>
                  ) : (
                    <p className="flex min-h-12 items-center justify-center gap-2 text-sm text-muted-foreground">
                      {waiting.length ? <ChefHat className="size-4" /> : <Utensils className="size-4" />}
                      {waiting.length ? "The kitchen has it" : "All served, waiting for the bill"}
                    </p>
                  )}
                  <Button variant="outline" className="h-11 sm:h-11" onClick={() => dispatch({ type: "add", on: true })}>
                    <Plus /> Add another round
                  </Button>
                </div>
              </>
            )}
          </div>
        </Panel>

        <Panel id="kitchen" title="Kitchen screens" who="One for each cook" active={screen}>
          <div className="frost frost-flat flex min-h-[31rem] flex-1 flex-col overflow-hidden rounded-[1.75rem] xl:min-h-0">
            <div className="scroll-thin grid min-h-0 flex-1 items-start gap-4 overflow-y-auto p-4 sm:grid-cols-3 sm:gap-3">
              {STATIONS.map((station) => {
                const foods = waiting.filter((i) => i.categoryId === station.id);
                return (
                  <div key={station.id} className="min-w-0">
                    <p className="mb-3 flex items-center gap-2 text-sm">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: station.color }} />
                      <span className="min-w-0">
                        <b className="block truncate">{station.name}</b>
                        <span className="text-muted-foreground">{station.cook}</span>
                      </span>
                    </p>
                    <AnimatePresence mode="wait" initial={false}>
                      {foods.length ? (
                        <motion.div key="ticket" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} className="ticket px-3 pt-3" style={{ ["--ticket-accent" as string]: station.color }}>
                          <p className="text-xl font-bold">Table T5</p>
                          <p className="text-muted-foreground">Dine-in · #{s.no}</p>
                          <hr className="ticket-rule my-2.5" />
                          <ul className="space-y-2 pb-1">
                            {foods.map((i) => {
                              const cooking = i.status === "cooking";
                              return (
                                <li key={i.id} className={cn("rounded-xl border-2 p-2.5", cooking ? "border-warning bg-warning-soft" : "border-transparent bg-muted")}>
                                  <p className="leading-5 font-semibold">
                                    {i.qty}× {i.name}
                                  </p>
                                  {i.round > 1 && <p className="text-xs text-muted-foreground">Added in round {i.round}</p>}
                                  <button
                                    onClick={() => cook(i)}
                                    aria-label={`${cooking ? "Done" : "Start"}: ${i.qty} ${i.name}`}
                                    className={cn(
                                      "mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg font-semibold text-white transition active:scale-[0.97]",
                                      cooking ? "bg-success-ink hover:bg-[#08573f]" : "bg-royal hover:bg-royal-strong",
                                    )}
                                  >
                                    {cooking ? <Check className="size-4" /> : <Play className="size-3.5 fill-current" />}
                                    {cooking ? "Done" : "Start"}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </motion.div>
                      ) : (
                        <motion.p key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="rounded-xl border border-dashed border-input bg-white/50 px-3 py-6 text-center text-sm text-muted-foreground sm:py-12">
                          All caught up
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
            {waiting.length > 0 && (
              <div className="border-t border-line p-3 text-center">
                <button onClick={() => cook()} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-brand hover:bg-white">
                  <Flame className="size-4" /> Let the cooks finish everything
                </button>
              </div>
            )}
          </div>
        </Panel>

        <Panel id="counter" title="Counter" who="Priya" active={screen}>
          <div className="flex flex-1 flex-col gap-4 xl:min-h-0">
            <div className="ticket flex min-h-0 flex-col px-5 pt-4" style={{ ["--ticket-accent" as string]: "var(--color-royal)" }}>
              <p className="text-xl font-bold">{s.items.length ? "Table T5" : last ? `Bill #${last.orderNo} settled` : "Table T5 is free"}</p>
              <p className="text-muted-foreground">{s.items.length ? `Order #${s.no}` : last ? `${moneyWhole(last.total)} paid by ${last.paymentMode === "upi" ? "UPI" : last.paymentMode}. Table T5 is free again.` : "Send an order from the waiter's phone and its bill opens here."}</p>
              {s.items.length > 0 && (
                <>
                  <hr className="ticket-rule my-3" />
                  <ul className="scroll-thin min-h-0 space-y-1.5 overflow-y-auto">
                    {s.items.map((i) => (
                      <li key={i.id} className="flex justify-between gap-3">
                        <span className="truncate">
                          {i.qty} × {i.name}
                        </span>
                        <span className="tabular">{money(i.price * i.qty)}</span>
                      </li>
                    ))}
                  </ul>
                  <hr className="ticket-rule my-3" />
                  <p className="flex items-baseline justify-between text-lg font-bold">
                    To pay <span className="tabular">{money(total)}</span>
                  </p>
                  <div role="group" aria-label="Payment" className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1">
                    {PAYMENT_MODES.map((m) => (
                      <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} className={cn("min-h-10 rounded-lg font-semibold", mode === m ? "bg-card shadow-card" : "text-muted-foreground")}>
                        {m === "upi" ? "UPI" : m === "cash" ? "Cash" : "Card"}
                      </button>
                    ))}
                  </div>
                  <Button className="mt-3 h-12 w-full sm:h-12" disabled={waiting.length > 0} onClick={settle}>
                    <ReceiptText /> Settle · {moneyWhole(total)}
                  </Button>
                  <p className="mt-2 min-h-10 text-pretty text-muted-foreground">{waiting.length > 0 && "You can settle once the kitchen has finished every food."}</p>
                </>
              )}
            </div>

            <div className="frost frost-flat shrink-0 rounded-[1.5rem] p-5 xl:mt-auto">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <TrendingUp className="size-4 text-success" /> The owner sees
              </p>
              <CountUp value={sales} format={(n) => moneyWhole(Math.round(n / 100) * 100)} className="tabular mt-1 block text-3xl font-bold" />
              <p className="mt-1 text-sm text-muted-foreground">
                {s.closed.length === 0 ? "No bills settled yet" : `${s.closed.length} ${s.closed.length === 1 ? "bill" : "bills"} settled`}
                {best && ` · Best seller: ${best[0]}`}
              </p>
            </div>
          </div>
        </Panel>
      </div>

      <div className="mt-6 flex min-h-11 flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p role="status">
          {waiting.length
            ? "Now cook: press Start, then Done. Each cook sees only their own foods."
            : ready.length
              ? "Food is ready. Serve it from the waiter's phone."
              : s.items.length
                ? "Everything is served. Take the payment at the counter."
                : last
                  ? "Table T5 is free. Take another order and watch the sales grow."
                  : "Start on the waiter's phone: change the order, then send it to the kitchen."}
        </p>
        {(s.items.length > 0 || last) && (
          <button
            onClick={() => {
              dispatch({ type: "reset" });
              show("waiter");
            }}
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-royal hover:underline"
          >
            <RotateCcw className="size-4" /> Start over
          </button>
        )}
      </div>
    </div>
  );
}
