import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "react-router";
import { Banknote, CreditCard, Loader2, Minus, Plus, SearchX, ShoppingBag, Smartphone, StickyNote, Trash2, UtensilsCrossed, X } from "lucide-react";
import { toast } from "sonner";
import { VegMark } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Label } from "@workspace/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@workspace/ui/components/sheet";
import { AnimatePresence, motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import {
  api,
  money,
  ORDER_TYPE_LABEL,
  ORDER_TYPES,
  PAYMENT_MODES,
  type MenuItem,
  type Order,
  type OrderType,
  type PaymentMode,
  type TableStatus,
} from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { confirmAction } from "../lib/confirm";
import { printOrder } from "../lib/print";
import { cleanAmount, toPaise, useApi, useRealtime } from "../lib/hooks";
import { Chip, ColorDot, EmptyState, SearchInput, Segmented } from "../components/bits";
import { DishImage } from "../components/dish-image";

interface CartLine {
  /** Identifies the row on screen: the same dish can be on two lines with different notes. */
  key: number;
  menuItemId: number;
  qty: number;
  notes: string;
}

const MAX_QTY = 99;
const PAYMENT = {
  cash: { label: "Cash", icon: Banknote },
  upi: { label: "UPI", icon: Smartphone },
  card: { label: "Card", icon: CreditCard },
} as const;

/** Tablets and up keep the order beside the menu; phones open it as a sheet. */
const wide = window.matchMedia("(min-width: 48rem)");
function onWideChange(fn: () => void) {
  wide.addEventListener("change", fn);
  return () => wide.removeEventListener("change", fn);
}
const useWide = () => useSyncExternalStore(onWideChange, () => wide.matches);

export function PosPage() {
  const { data: setup } = useBootstrap();
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [params, setParams] = useSearchParams();
  // A restaurant with no tables can't take a dine-in order, so it starts on takeaway.
  const [type, setType] = useState<OrderType>(() => (params.get("table") || setup!.tables.length > 0 ? "dine_in" : "takeaway"));
  const [tableId, setTableId] = useState<number | null>(Number(params.get("table")) || null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [discount, setDiscount] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [printKot, setPrintKot] = useState(true);
  const [printBill, setPrintBill] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const isWide = useWide();
  const nextKey = useRef(1);
  const linesEnd = useRef<HTMLDivElement>(null);

  const { categories, menuItems, restaurant } = setup!;
  const tables = useApi<TableStatus[]>("/tables/status");
  // Keep "free" and "open" in the table list true while waiters take orders.
  useRealtime((e) => e.type !== "item.updated" && void tables.reload());
  const byId = useMemo(() => new Map(menuItems.map((m) => [m.id, m])), [menuItems]);
  const categoryColor = (id: number | null) => categories.find((c) => c.id === id)?.color ?? "#8a96b3";

  const search = query.trim().toLowerCase();
  const visible = menuItems.filter((m) => (categoryId === "all" || m.categoryId === categoryId) && m.name.toLowerCase().includes(search));

  const lines = cart.map((l) => ({ ...l, item: byId.get(l.menuItemId)! })).filter((l) => l.item);
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  const discountPaise = Math.min(toPaise(discount), subtotal);
  const dineIn = type === "dine_in";
  const total = subtotal - (dineIn ? 0 : discountPaise);
  const openOrder = tables.data?.find((t) => t.id === tableId)?.order ?? null;

  // Bring a newly added dish into view when the order is longer than the panel.
  const lineCount = cart.length;
  const shownLines = useRef(lineCount);
  useEffect(() => {
    if (lineCount > shownLines.current) linesEnd.current?.scrollIntoView({ block: "nearest" });
    shownLines.current = lineCount;
  }, [lineCount]);

  function add(item: MenuItem) {
    if (!item.isAvailable || busy) return;
    const key = nextKey.current++;
    setCart((c) => {
      const found = c.find((l) => l.menuItemId === item.id && !l.notes);
      if (found) return c.map((l) => (l === found ? { ...l, qty: Math.min(l.qty + 1, MAX_QTY) } : l));
      return [...c, { key, menuItemId: item.id, qty: 1, notes: "" }];
    });
  }

  /** The minus on a dish card: takes from the plain line first, then from the newest one with a note. */
  function takeOne(item: MenuItem) {
    const own = cart.filter((l) => l.menuItemId === item.id);
    const line = own.find((l) => !l.notes) ?? own.at(-1);
    if (line) change(line.key, { qty: line.qty - 1 });
  }

  function change(key: number, patch: Partial<CartLine>) {
    if (busy) return;
    setCart((c) => c.map((l) => (l.key === key ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));
  }

  async function clearCart() {
    const ok = await confirmAction({ title: "Clear this order?", description: "Every dish on it is removed. Nothing has been sent to the kitchen yet.", confirmLabel: "Clear order", destructive: true });
    if (ok) {
      setCart([]);
      setNoteFor(null);
    }
  }

  function reset() {
    setCart([]);
    setTableId(null);
    if (params.has("table")) setParams({}, { replace: true });
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setDiscount("");
    setNoteFor(null);
  }

  async function placeOrder() {
    setBusy(true);
    try {
      const order = await api<Order & { addedItemIds: number[]; noCookCategories: string[] }>("/orders", {
        method: "POST",
        body: {
          type,
          tableId: dineIn ? tableId : null,
          customerName: customerName || null,
          customerPhone: customerPhone || null,
          customerAddress: type === "delivery" ? customerAddress : null,
          discount: discountPaise,
          paymentMode,
          items: cart.map((l) => ({ menuItemId: l.menuItemId, qty: l.qty, notes: l.notes || null })),
        },
      });
      toast.success(dineIn ? `Sent to the kitchen for table ${order.tableNo}` : `Order #${order.orderNo} sent to the kitchen`);
      reset();
      setSheetOpen(false);
      void tables.reload();
      if (order.noCookCategories.length) {
        toast.warning(`No cook is assigned to ${order.noCookCategories.join(", ")}`, {
          description: "Those foods won't show on any kitchen screen. Give a cook that category in Staff.",
          duration: 12000,
        });
      }
      // Table bills print when the table settles; only this round's KOT prints now.
      const bill = printBill && !dineIn;
      if (printKot || bill) {
        const results = await printOrder(order, setup!, { kot: printKot, bill, itemIds: order.addedItemIds });
        for (const r of results.filter((r) => !r.ok)) toast.error(`${r.label}: ${r.error}`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (menuItems.length === 0) {
    return (
      <EmptyState title="Your menu is empty" icon={UtensilsCrossed} action={<Button asChild><a href="#/menu">Add menu items</a></Button>}>
        Add foods and give each one a category, then come back here to bill.
      </EmptyState>
    );
  }

  const missing =
    cart.length === 0
      ? "Add items to start an order"
      : dineIn && !tableId
        ? "Pick a table"
        : type === "delivery" && !customerAddress
          ? "Enter the delivery address"
          : null;
  const itemCount = cart.reduce((n, l) => n + l.qty, 0);
  const inCart = (id: number) => cart.filter((l) => l.menuItemId === id).reduce((n, l) => n + l.qty, 0);
  const ready = !busy && !missing;

  const ticket = (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && ready) {
          e.preventDefault();
          void placeOrder();
        }
      }}
    >
      <div className="flex items-center gap-2 px-4 pt-4 pb-3 lg:px-5">
        <h2 className="text-lg font-bold">Current order</h2>
        {itemCount > 0 && <span className="rounded-full bg-royal-soft px-2.5 py-0.5 text-xs font-semibold text-royal tabular">{itemCount} {itemCount === 1 ? "item" : "items"}</span>}
        {cart.length > 0 && (
          <button onClick={clearCart} disabled={busy} className="ml-auto flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm text-muted-foreground transition-colors hover:bg-danger-soft hover:text-danger-ink max-md:mr-8">
            <Trash2 className="size-4" /> Clear
          </button>
        )}
      </div>
      <div className="px-4 lg:px-5">
        <Segmented id="order-type" label="Order type" value={type} onChange={setType} options={ORDER_TYPES.map((t) => ({ value: t, label: ORDER_TYPE_LABEL[t] }))} />
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-2 lg:px-5">
        <div className="grid grid-cols-2 gap-2">
          {dineIn &&
            (tables.error && !tables.data ? (
              <button onClick={() => void tables.reload()} className="col-span-2 rounded-xl bg-danger-soft px-3 py-2.5 text-left text-sm text-danger-ink">
                Couldn't load the tables. <span className="font-semibold underline">Try again</span>
              </button>
            ) : tables.data?.length === 0 ? (
              <a href="#/tables" className="col-span-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm">
                No tables yet. <span className="font-semibold underline">Add tables</span>
              </a>
            ) : (
              <NativeSelect className="w-full bg-card" value={tableId ?? ""} onChange={(e) => setTableId(Number(e.target.value) || null)} aria-label="Table">
                <NativeSelectOption value="">{tables.data ? "Pick a table" : "Loading tables…"}</NativeSelectOption>
                {(tables.data ?? []).map((t) => (
                  <NativeSelectOption key={t.id} value={t.id}>
                    {t.name}
                    {t.order ? ` · open ${money(t.order.total)}` : " · free"}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ))}
          <Input className="bg-card" placeholder="Customer name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} aria-label="Customer name" />
          {!dineIn && <Input className="bg-card" placeholder="Phone" type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} aria-label="Phone" />}
          {type === "delivery" && (
            <Input className="col-span-2 bg-card" placeholder="Delivery address" value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} aria-label="Delivery address" />
          )}
        </div>

        {lines.length === 0 ? (
          <div className="grid place-items-center px-6 py-12 text-center">
            <span className="mb-3 grid size-14 place-items-center rounded-2xl bg-royal-soft text-royal">
              <ShoppingBag className="size-6" />
            </span>
            <p className="font-semibold">No dishes yet</p>
            <p className="mt-0.5 text-sm text-muted-foreground">Tap a dish to add it.</p>
          </div>
        ) : (
          <ul className="mt-3 space-y-2" aria-label="Dishes on this order">
            {lines.map((l) => (
              <li key={l.key} className="animate-in rounded-2xl border bg-card p-2 duration-200 fade-in-0 slide-in-from-right-2">
                <div className="flex gap-3">
                  <DishImage name={l.item.name} color={categoryColor(l.item.categoryId)} className="size-16 shrink-0 rounded-xl" iconClassName="size-5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-1">
                      <p className="min-w-0 flex-1 pt-0.5 text-sm leading-snug font-semibold">{l.item.name}</p>
                      <button
                        className={cn("grid size-9 shrink-0 place-items-center rounded-lg hover:bg-muted lg:size-8", l.notes ? "text-warning-ink" : "text-muted-foreground")}
                        onClick={() => setNoteFor(noteFor === l.key ? null : l.key)}
                        aria-expanded={noteFor === l.key}
                        aria-label={`Cooking note for ${l.item.name}`}
                        title="Cooking note"
                      >
                        <StickyNote className="size-4" />
                      </button>
                      <button
                        className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-danger-soft hover:text-danger-ink lg:size-8"
                        onClick={() => change(l.key, { qty: 0 })}
                        aria-label={`Remove ${l.item.name}`}
                        title="Remove"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <Stepper name={l.item.name} qty={l.qty} onLess={() => change(l.key, { qty: l.qty - 1 })} onMore={() => change(l.key, { qty: Math.min(l.qty + 1, MAX_QTY) })} />
                      <span className="text-right leading-tight tabular">
                        <span className="block text-sm font-bold">{money(l.item.price * l.qty)}</span>
                        <span className="block text-xs text-muted-foreground">{money(l.item.price)} each</span>
                      </span>
                    </div>
                  </div>
                </div>
                {noteFor === l.key ? (
                  <div className="mt-2 flex gap-1">
                    <Input
                      autoFocus
                      className="h-10 text-sm"
                      placeholder="e.g. less spicy, no onion"
                      aria-label={`Cooking note for ${l.item.name}`}
                      value={l.notes}
                      onChange={(e) => change(l.key, { notes: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && setNoteFor(null)}
                    />
                    <button onClick={() => change(l.key, { notes: "" })} className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-muted" aria-label="Clear note">
                      <X className="size-4" />
                    </button>
                  </div>
                ) : (
                  l.notes && <p className="mt-1.5 rounded-lg bg-warning-soft px-2.5 py-1 text-xs text-warning-ink">{l.notes}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        <div ref={linesEnd} />
      </div>

      {/* Checkout */}
      <div className="border-t bg-card px-4 pt-3 pb-4 shadow-[0_-12px_28px_-20px_rgb(22_78_133/0.35)] lg:px-5 max-md:pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="tabular">{money(subtotal)}</span>
          </div>
          {!dineIn && (
            <div className="flex items-center justify-between text-muted-foreground">
              <label htmlFor="pos-discount">Discount (₹)</label>
              <Input id="pos-discount" className="h-9 w-24 text-right tabular text-foreground" inputMode="decimal" placeholder="0" value={discount} onChange={(e) => setDiscount(cleanAmount(e.target.value))} />
            </div>
          )}
          <div className="flex items-baseline justify-between pt-0.5">
            <span className="text-base font-semibold">{dineIn && openOrder ? "Adding" : "To pay"}</span>
            <span className="text-2xl font-bold tracking-tight tabular" aria-live="polite">{money(total)}</span>
          </div>
          {dineIn && (
            <p className="text-xs text-pretty text-muted-foreground">
              {openOrder ? `Table ${openOrder.tableNo} already has ${money(openOrder.total)} open. ` : ""}Payment and discount are taken on Tables, when the table asks for the bill.
            </p>
          )}
        </div>
        {!dineIn && (
          <div role="group" aria-label="Payment" className="mt-3 grid grid-cols-3 gap-2">
            {PAYMENT_MODES.map((m) => {
              const { label, icon: Icon } = PAYMENT[m];
              const on = paymentMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPaymentMode(m)}
                  className={cn("flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm transition-colors", on ? "border-royal bg-royal-soft font-semibold text-royal ring-1 ring-royal" : "bg-card hover:bg-muted")}
                >
                  <Icon className="size-4" /> {label}
                </button>
              );
            })}
          </div>
        )}
        <div className="mt-3 flex gap-5 text-sm">
          <Label className="flex min-h-8 items-center gap-2 font-normal">
            <Checkbox checked={printKot} onCheckedChange={(v) => setPrintKot(v === true)} /> Print KOT
          </Label>
          {!dineIn && (
            <Label className="flex min-h-8 items-center gap-2 font-normal">
              <Checkbox checked={printBill} onCheckedChange={(v) => setPrintBill(v === true)} /> Print bill
            </Label>
          )}
        </div>
        <Button size="lg" className="mt-2 h-13 w-full rounded-2xl text-base" disabled={!ready} onClick={placeOrder} title="Ctrl + Enter">
          {busy ? (
            <>
              <Loader2 className="size-5 animate-spin" /> Sending…
            </>
          ) : (
            (missing ?? (dineIn ? `Send to kitchen · ${money(total)}` : `Complete order · ${money(total)}`))
          )}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="pos pos-ground -mx-4 -mt-5 -mb-24 grid min-h-[calc(100svh-4rem)] grid-cols-[minmax(0,1fr)] sm:-mx-6 md:h-[calc(100svh-7.75rem-env(safe-area-inset-bottom))] md:min-h-0 md:grid-cols-[minmax(0,1fr)_336px] md:grid-rows-[minmax(0,1fr)] lg:-mx-8 lg:-mt-7 lg:-mb-10 lg:h-[calc(100svh-4rem)] xl:grid-cols-[minmax(0,1fr)_400px]">
      {/* Menu */}
      <section aria-label="Menu" className="flex min-h-0 flex-col px-4 pt-5 max-md:pb-44 sm:px-6 lg:pt-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-muted-foreground">{restaurant.name}</p>
            <h1 className="text-2xl font-bold sm:text-[1.75rem] sm:leading-9">Billing</h1>
          </div>
          <SearchInput
            className="w-full sm:w-64 xl:w-80 [&_input]:h-11 [&_input]:rounded-xl [&_input]:bg-card"
            placeholder="Search dishes"
            title="Press / to search, Enter to add the first dish"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              if (e.key !== "Enter" || e.ctrlKey || e.metaKey || !search) return;
              const first = visible.find((m) => m.isAvailable);
              if (first) {
                add(first);
                setQuery("");
              }
            }}
          />
        </div>
        <div role="group" aria-label="Categories" className="scrollbar-none -mx-4 mb-4 flex shrink-0 gap-2 overflow-x-auto px-4 py-0.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
          {[{ id: "all" as const, name: "All", color: "" }, ...categories].map((c) => {
            const on = categoryId === c.id;
            return (
              <Chip key={c.id} on={on} onClick={() => setCategoryId(c.id)} className="min-h-10 px-4 sm:min-h-10">
                {c.color && <ColorDot color={c.color} className={on ? "ring-2 ring-white/70" : undefined} />}
                {c.name}
                <span className={cn("text-xs tabular", on ? "text-white/80" : "text-muted-foreground")}>{c.id === "all" ? menuItems.length : menuItems.filter((m) => m.categoryId === c.id).length}</span>
              </Chip>
            );
          })}
        </div>
        {visible.length === 0 ? (
          <EmptyState title="No dishes match" icon={SearchX} action={<Button variant="outline" onClick={() => { setQuery(""); setCategoryId("all"); }}>Show all dishes</Button>}>
            Check the spelling or pick another category.
          </EmptyState>
        ) : (
          <div className="scroll-thin -mx-1 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 px-1 pt-1 pb-6 sm:grid-cols-[repeat(auto-fill,minmax(176px,1fr))] sm:gap-4 md:overflow-y-auto">
            {visible.map((m) => (
              <DishCard key={m.id} item={m} color={categoryColor(m.categoryId)} count={inCart(m.id)} onAdd={() => add(m)} onLess={() => takeOne(m)} />
            ))}
          </div>
        )}
      </section>

      {isWide ? (
        <aside aria-label="Order" className="pos-glass flex min-h-0 flex-col border-l">
          {ticket}
        </aside>
      ) : (
        <>
          <AnimatePresence>
            {cart.length > 0 && (
              <motion.button
                initial={{ y: 24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 24, opacity: 0 }}
                onClick={() => setSheetOpen(true)}
                className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mx-auto flex h-14 max-w-md items-center gap-3 rounded-2xl bg-navy px-5 font-semibold text-white shadow-float"
              >
                <ShoppingBag className="size-5 text-teal-bright" />
                View order · {itemCount} {itemCount === 1 ? "item" : "items"}
                <span className="ml-auto tabular">{money(total)}</span>
              </motion.button>
            )}
          </AnimatePresence>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetContent side="bottom" className="pos h-[92svh] gap-0 overflow-hidden rounded-t-3xl" onOpenAutoFocus={(e) => e.preventDefault()}>
              <SheetTitle className="sr-only">Current order</SheetTitle>
              <SheetDescription className="sr-only">Dishes, totals and payment</SheetDescription>
              {ticket}
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  );
}

/** The whole card adds the dish. Once it is on the order, a stepper sits above that tap area. */
function DishCard({ item, color, count, onAdd, onLess }: { item: MenuItem; color: string; count: number; onAdd: () => void; onLess: () => void }) {
  const on = count > 0;
  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card transition-[box-shadow,border-color,translate] duration-200",
        item.isAvailable && "hover:-translate-y-0.5 hover:shadow-lift",
        on && "border-royal ring-1 ring-royal",
      )}
    >
      <button onClick={onAdd} disabled={!item.isAvailable} aria-label={`Add ${item.name}, ${money(item.price)}${item.isAvailable ? "" : ", sold out"}`} className="absolute inset-0 z-[1] rounded-2xl disabled:cursor-not-allowed" />
      <div className="relative h-[120px] shrink-0 overflow-hidden sm:h-[136px] xl:h-[150px]">
        <DishImage name={item.name} color={color} className={cn("size-full transition-transform duration-300", item.isAvailable ? "group-hover:scale-[1.04]" : "opacity-50 grayscale")} />
        <span className="absolute top-2 left-2 grid size-6 place-items-center rounded-lg bg-white/90 shadow-card">
          <VegMark veg={item.isVeg} />
        </span>
        {on && (
          <motion.span key={count} initial={{ scale: 0.7 }} animate={{ scale: 1 }} transition={{ duration: 0.16 }} className="absolute top-2 right-2 grid h-7 min-w-7 place-items-center rounded-full bg-royal px-2 text-sm font-bold text-white shadow-card tabular">
            {count}
          </motion.span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <p className="line-clamp-2 text-sm leading-tight font-semibold">{item.name}</p>
        <p className={cn("mt-1 flex items-center gap-1.5 text-xs", item.isAvailable ? "text-muted-foreground" : "font-semibold text-danger-ink")}>
          <span className={cn("size-1.5 rounded-full", item.isAvailable ? "bg-success" : "bg-danger")} />
          {item.isAvailable ? "Available" : "Sold out"}
        </p>
        <div className="mt-auto flex min-h-12 flex-wrap items-center justify-between gap-1 pt-2">
          <span className="text-base font-bold tabular sm:text-lg">{money(item.price)}</span>
          {on ? (
            <Stepper className="relative z-[2]" name={item.name} qty={count} onLess={onLess} onMore={onAdd} compact />
          ) : (
            item.isAvailable && (
              <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-royal-soft text-royal transition-colors group-hover:bg-royal group-hover:text-white">
                <Plus className="size-5" />
              </span>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function Stepper({ name, qty, onLess, onMore, compact, className }: { name: string; qty: number; onLess: () => void; onMore: () => void; compact?: boolean; className?: string }) {
  const button = "grid size-10 place-items-center rounded-xl text-royal transition-colors hover:bg-royal hover:text-white lg:size-9";
  return (
    <span className={cn("flex w-fit shrink-0 items-center rounded-xl bg-royal-soft", className)}>
      <button type="button" className={button} onClick={onLess} aria-label={`One less ${name}`}>
        <Minus className="size-4" />
      </button>
      {!compact && <span className="w-7 text-center text-sm font-bold tabular">{qty}</span>}
      <button type="button" className={button} onClick={onMore} aria-label={`One more ${name}`}>
        <Plus className="size-4" />
      </button>
    </span>
  );
}
