import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Minus, Plus, SearchX, ShoppingBag, StickyNote, UtensilsCrossed, X } from "lucide-react";
import { toast } from "sonner";
import { VegMark } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Label } from "@workspace/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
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
import { printOrder } from "../lib/print";
import { cleanAmount, toPaise, useApi, useRealtime } from "../lib/hooks";
import { Chip, ColorDot, EmptyState, SearchInput, Segmented } from "../components/bits";

interface CartLine {
  menuItemId: number;
  qty: number;
  notes: string;
}

export function PosPage() {
  const { data: setup } = useBootstrap();
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [params, setParams] = useSearchParams();
  const [type, setType] = useState<OrderType>("dine_in");
  const [tableId, setTableId] = useState<number | null>(Number(params.get("table")) || null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [discount, setDiscount] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [printKot, setPrintKot] = useState(true);
  const [printBill, setPrintBill] = useState(true);
  const [busy, setBusy] = useState(false);

  const { categories, menuItems } = setup!;
  const tables = useApi<TableStatus[]>("/tables/status");
  // Keep "free" and "open" in the table list true while waiters take orders.
  useRealtime((e) => e.type !== "item.updated" && void tables.reload());
  const byId = useMemo(() => new Map(menuItems.map((m) => [m.id, m])), [menuItems]);
  const categoryColor = (id: number | null) => categories.find((c) => c.id === id)?.color ?? "#8a96b3";

  const visible = menuItems.filter(
    (m) =>
      (categoryId === "all" || m.categoryId === categoryId) &&
      (!query || m.name.toLowerCase().includes(query.toLowerCase())),
  );

  const lines = cart.map((l) => ({ ...l, item: byId.get(l.menuItemId)! })).filter((l) => l.item);
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  const discountPaise = Math.min(toPaise(discount), subtotal);
  const dineIn = type === "dine_in";
  const total = subtotal - (dineIn ? 0 : discountPaise);
  const openOrder = tables.data?.find((t) => t.id === tableId)?.order ?? null;

  function add(item: MenuItem) {
    if (!item.isAvailable) return;
    setCart((c) => {
      const found = c.find((l) => l.menuItemId === item.id && !l.notes);
      if (found) return c.map((l) => (l === found ? { ...l, qty: l.qty + 1 } : l));
      return [...c, { menuItemId: item.id, qty: 1, notes: "" }];
    });
  }

  function change(index: number, patch: Partial<CartLine>) {
    setCart((c) => c.map((l, i) => (i === index ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));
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

  return (
    <div className="-mx-4 -mt-5 grid grid-cols-[minmax(0,1fr)] sm:-mx-6 lg:-mx-8 lg:-mt-7 lg:-mb-10 lg:h-[calc(100svh-4rem)] lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* Menu */}
      <section className="flex min-h-0 flex-col px-4 py-5 sm:px-6 lg:px-8 lg:pt-7 lg:pb-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold sm:text-[1.75rem]">Billing</h1>
          <SearchInput className="w-full sm:w-72" placeholder="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="scrollbar-none -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
          {[{ id: "all" as const, name: "All", color: "" }, ...categories].map((c) => (
            <Chip key={c.id} on={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
              {c.color && <ColorDot color={c.color} />}
              {c.name}
            </Chip>
          ))}
        </div>
        {visible.length === 0 && (
          <EmptyState title="No dishes match" icon={SearchX} action={<Button variant="outline" onClick={() => { setQuery(""); setCategoryId("all"); }}>Show all dishes</Button>}>
            Check the spelling or pick another category.
          </EmptyState>
        )}
        <div className="scroll-thin -m-1 grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(145px,1fr))] gap-3 p-1 pb-6 sm:grid-cols-[repeat(auto-fill,minmax(172px,1fr))] lg:overflow-y-auto">
          {visible.map((m) => {
            const count = inCart(m.id);
            return (
              <button
                key={m.id}
                onClick={() => add(m)}
                disabled={!m.isAvailable}
                className={cn(
                  "lift panel relative flex min-h-28 flex-col justify-between overflow-hidden p-3.5 text-left disabled:cursor-not-allowed disabled:opacity-50",
                  count > 0 && "border-royal/50 bg-royal-soft/50",
                )}
              >
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: categoryColor(m.categoryId) }} />
                <span className="flex items-start gap-2 pt-1 text-sm leading-snug font-semibold">
                  <VegMark veg={m.isVeg} className="mt-0.5" />
                  {m.name}
                </span>
                <span className="mt-3 flex items-center justify-between">
                  <span className="text-sm tabular">{money(m.price)}</span>
                  {!m.isAvailable ? (
                    <span className="text-xs font-semibold text-danger-ink">Sold out</span>
                  ) : (
                    count > 0 && (
                      <motion.span key={count} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ duration: 0.18 }} className="grid h-6 min-w-6 place-items-center rounded-full bg-royal px-1.5 text-xs font-bold text-white tabular">
                        {count}
                      </motion.span>
                    )
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Phones: the order sits below the menu, so offer a jump to it. */}
      <AnimatePresence>
        {cart.length > 0 && (
          <motion.button
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            onClick={() => document.getElementById("order-ticket")?.scrollIntoView({ behavior: "smooth" })}
            className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mx-auto flex h-13 max-w-md items-center gap-3 rounded-2xl bg-navy px-5 text-sm font-semibold text-white shadow-float lg:hidden"
          >
            <ShoppingBag className="size-5 text-teal-bright" />
            View order · {itemCount} {itemCount === 1 ? "item" : "items"}
            <span className="ml-auto tabular">{money(total)}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Order ticket */}
      <aside id="order-ticket" className="flex min-h-0 scroll-mt-16 flex-col border-t bg-mist/70 p-4 sm:p-5 max-lg:pb-24 lg:border-t-0 lg:border-l">
        <div className="ticket flex min-h-[420px] flex-1 flex-col px-5 pt-4 lg:min-h-0" style={{ ["--ticket-accent" as string]: "var(--color-royal)" }}>
          <Segmented id="order-type" label="Order type" value={type} onChange={setType} options={ORDER_TYPES.map((t) => ({ value: t, label: ORDER_TYPE_LABEL[t] }))} />

          <div className="mt-3 grid grid-cols-2 gap-2">
            {type === "dine_in" &&
              (tables.data?.length === 0 ? (
                <a href="#/tables" className="col-span-2 rounded-lg bg-warning-soft px-3 py-2 text-sm">
                  No tables yet. <span className="font-semibold underline">Add tables</span>
                </a>
              ) : (
                <NativeSelect className="w-full" value={tableId ?? ""} onChange={(e) => setTableId(Number(e.target.value) || null)} aria-label="Table">
                  <NativeSelectOption value="">Pick a table</NativeSelectOption>
                  {(tables.data ?? []).map((t) => (
                    <NativeSelectOption key={t.id} value={t.id}>
                      {t.name}
                      {t.order ? ` · open ${money(t.order.total)}` : " · free"}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              ))}
            <Input placeholder="Customer name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} aria-label="Customer name" />
            {type !== "dine_in" && (
              <Input placeholder="Phone" type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} aria-label="Phone" />
            )}
            {type === "delivery" && (
              <Input
                className="col-span-2"
                placeholder="Delivery address"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                aria-label="Delivery address"
              />
            )}
          </div>

          <hr className="ticket-rule my-3" />

          <div className="scroll-thin -mr-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-2">
            {lines.length === 0 && (
              <div className="py-10 text-center text-muted-foreground">
                <ShoppingBag className="mx-auto mb-2 size-7 opacity-50" />
                Tap dishes to add them
              </div>
            )}
            {lines.map((l, i) => (
              <div key={i} className="animate-in duration-200 fade-in-0 slide-in-from-left-2">
                <div className="flex items-center gap-1.5">
                  <ColorDot color={categoryColor(l.item.categoryId)} />
                  <span className="min-w-0 flex-1 leading-tight">{l.item.name}</span>
                  <span className="flex shrink-0 items-center rounded-lg bg-muted">
                    <button className="grid size-9 place-items-center rounded-lg hover:bg-mist sm:size-7" onClick={() => change(i, { qty: l.qty - 1 })} aria-label={`One less ${l.item.name}`}>
                      <Minus className="size-3.5" />
                    </button>
                    <span className="w-5 text-center font-semibold tabular">{l.qty}</span>
                    <button className="grid size-9 place-items-center rounded-lg hover:bg-mist sm:size-7" onClick={() => change(i, { qty: l.qty + 1 })} aria-label={`One more ${l.item.name}`}>
                      <Plus className="size-3.5" />
                    </button>
                  </span>
                  <span className="w-20 shrink-0 text-right tabular">{money(l.item.price * l.qty)}</span>
                  <button
                    className={cn("grid size-9 shrink-0 place-items-center rounded-lg hover:bg-muted sm:size-7", l.notes ? "text-warning-ink" : "text-muted-foreground")}
                    onClick={() => setNoteFor(noteFor === i ? null : i)}
                    aria-label={`Cooking note for ${l.item.name}`}
                  >
                    <StickyNote className="size-3.5" />
                  </button>
                </div>
                {noteFor === i && (
                  <div className="mt-1 flex gap-1 pl-4">
                    <Input
                      autoFocus
                      className="h-9 text-xs sm:h-8"
                      placeholder="e.g. less spicy, no onion"
                      aria-label={`Cooking note for ${l.item.name}`}
                      value={l.notes}
                      onChange={(e) => change(i, { notes: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && setNoteFor(null)}
                    />
                    <button onClick={() => change(i, { notes: "" })} className="p-1" aria-label="Clear note">
                      <X className="size-3.5" />
                    </button>
                  </div>
                )}
                {noteFor !== i && l.notes && <p className="pl-4 text-xs text-muted-foreground">› {l.notes}</p>}
              </div>
            ))}
          </div>

          <hr className="ticket-rule my-3" />
          <div className="space-y-1 text-sm">
            <Row label="Subtotal" value={money(subtotal)} />
            {!dineIn && (
              <div className="flex items-center justify-between">
                <span>Discount ₹</span>
                <Input className="h-9 w-24 text-right tabular sm:h-7" inputMode="decimal" value={discount} onChange={(e) => setDiscount(cleanAmount(e.target.value))} aria-label="Discount in rupees" />
              </div>
            )}
            <div className="flex justify-between pt-1 text-xl font-bold">
              <span>{dineIn && openOrder ? "Adding" : "Total"}</span>
              <span className="tabular">{money(total)}</span>
            </div>
            {dineIn && openOrder && (
              <p className="text-xs text-muted-foreground">
                Table {openOrder.tableNo} already has {money(openOrder.total)} open. The bill is settled from Tables.
              </p>
            )}
          </div>
          {!dineIn && (
            <Segmented id="payment" label="Payment" className="mt-3" value={paymentMode} onChange={setPaymentMode} options={PAYMENT_MODES.map((m) => ({ value: m, label: m === "upi" ? "UPI" : m === "cash" ? "Cash" : "Card" }))} />
          )}
          <div className="mt-3 mb-2 flex gap-5 text-sm">
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={printKot} onCheckedChange={(v) => setPrintKot(v === true)} /> Print KOT
            </Label>
            {!dineIn && (
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={printBill} onCheckedChange={(v) => setPrintBill(v === true)} /> Print bill
              </Label>
            )}
          </div>
        </div>
        <Button size="lg" className="mt-4 h-13 shrink-0 rounded-xl text-base" disabled={busy || !!missing} onClick={placeOrder}>
          {busy ? "Sending…" : (missing ?? (dineIn ? `Send to kitchen · ${money(total)}` : `Place order · ${money(total)}`))}
        </Button>
      </aside>
    </div>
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
