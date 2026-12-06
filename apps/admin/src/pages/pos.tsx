import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Minus, Pencil, Plus, Printer, ReceiptText, Search, StickyNote, X } from "lucide-react";
import { EditBillButton } from "../components/edit-bill";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Label } from "@workspace/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { cn } from "@workspace/ui/lib/utils";
import {
  api,
  formatMoney,
  ORDER_TYPE_LABEL,
  ORDER_TYPES,
  PAYMENT_MODES,
  type MenuItem,
  type Order,
  type OrderType,
  type PaymentMode,
  type TableStatus,
  billName,
  tableMark,
} from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { printOrder } from "../lib/print";
import { toPaise, useApi } from "../lib/hooks";
import { EmptyState, ColorDot } from "../components/bits";

const ITEM_STATUS: Record<string, string> = {
  pending: "waiting",
  cooking: "cooking",
  done: "ready",
  served: "served",
};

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
  /** Which of the table's bills, or a new one; null picks the only one. */
  const [pickedBill, setPickedBill] = useState<number | "new" | null>(params.get("bill") === "new" ? "new" : Number(params.get("bill")) || null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  /** The phone box only appears when asked for: most bills don't need a number. */
  const [askPhone, setAskPhone] = useState(false);
  const [discount, setDiscount] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [cashPart, setCashPart] = useState("");
  const [printKot, setPrintKot] = useState(true);
  const [printBill, setPrintBill] = useState(true);
  const [busy, setBusy] = useState(false);

  const { categories, menuItems } = setup!;
  const tables = useApi<TableStatus[]>("/tables/status");
  const byId = useMemo(() => new Map(menuItems.map((m) => [m.id, m])), [menuItems]);
  const categoryColor = (id: number | null) => categories.find((c) => c.id === id)?.color ?? "#9aa0a6";

  const visible = menuItems.filter(
    (m) =>
      (categoryId === "all" || m.categoryId === categoryId) &&
      (!query || m.name.toLowerCase().includes(query.toLowerCase())),
  );

  const lines = cart.map((l) => ({ ...l, item: byId.get(l.menuItemId)! })).filter((l) => l.item);
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  const dineIn = type === "dine_in";
  const bills = dineIn ? (tables.data?.find((t) => t.id === tableId)?.orders ?? []) : [];
  const openOrder = pickedBill === "new" ? null : (bills.find((o) => o.id === pickedBill) ?? (bills.length === 1 ? bills[0]! : null));
  const needsBill = pickedBill !== "new" && !openOrder && bills.length > 1;
  // A table's discount comes off everything on the table; a takeaway's off what's in the cart.
  const discountPaise = Math.min(toPaise(discount), subtotal + (dineIn && openOrder ? openOrder.subtotal : 0));
  const total = subtotal - (dineIn ? 0 : discountPaise);
  const onTable = dineIn && !!openOrder;
  const tableTotal = openOrder ? Math.max(openOrder.total + total - discountPaise, 0) : 0;
  const tablePayable = openOrder ? Math.max(openOrder.total - discountPaise, 0) : 0;
  const splitCash = Math.min(toPaise(cashPart), tablePayable);
  const splitUpi = tablePayable - splitCash;
  const stillCooking = openOrder?.items.filter((i) => i.status === "pending" || i.status === "cooking") ?? [];

  function add(item: MenuItem) {
    if (!item.isAvailable) return;
    setCart((c) => {
      const found = c.find((l) => l.menuItemId === item.id && !l.notes);
      if (found) return c.map((l) => (l === found ? { ...l, qty: l.qty + 1 } : l));
      return [...c, { menuItemId: item.id, qty: 1, notes: "" }];
    });
  }

  function removeOne(item: MenuItem) {
    setCart((c) => {
      let at = -1;
      for (let i = c.length - 1; i >= 0; i--) {
        if (c[i]!.menuItemId !== item.id) continue;
        if (!c[i]!.notes) {
          at = i;
          break;
        }
        if (at === -1) at = i;
      }
      if (at === -1) return c;
      return c.map((l, i) => (i === at ? { ...l, qty: l.qty - 1 } : l)).filter((l) => l.qty > 0);
    });
  }

  const qtyInOrder = (id: number) => cart.reduce((n, l) => (l.menuItemId === id ? n + l.qty : n), 0);

  function change(index: number, patch: Partial<CartLine>) {
    setCart((c) => c.map((l, i) => (i === index ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));
  }

  function reset() {
    setCart([]);
    setTableId(null);
    setPickedBill(null);
    if (params.has("table")) setParams({}, { replace: true });
    setCustomerName("");
    setCustomerPhone("");
    setAskPhone(false);
    setDiscount("");
    setNoteFor(null);
  }

  /** Prints the bill for what's on the table now, without settling it. */
  async function printTableBill(order: Order) {
    const results = await printOrder(order, setup!, { kot: false, bill: true });
    if (results.length === 0) toast.info("Add a bill printer in Printers first");
    for (const r of results) {
      if (r.ok) toast.success(`Printed bill for table ${tableMark(order.tableNo, order.billLabel)}`);
      else toast.error(`${r.label}: ${r.error}`);
    }
  }

  /** Takes payment for the picked table, prints its bill and frees the table. */
  async function settleTable(order: Order) {
    setBusy(true);
    try {
      const closed = await api<Order>(`/orders/${order.id}/settle`, {
        method: "POST",
        body: { paymentMode, discount: discountPaise, cashAmount: paymentMode === "upi" ? splitCash : 0 },
      });
      const how = closed.paymentMode === "split" ? `${formatMoney(closed.paidCash)} cash + ${formatMoney(closed.paidUpi)} UPI` : paymentMode.toUpperCase();
      toast.success(`Table ${tableMark(order.tableNo, order.billLabel)} settled · ${formatMoney(closed.total)} by ${how}`);
      if (printBill) await printTableBill(closed);
      setDiscount("");
      setCashPart("");
      // Stay on the table while it has other bills to take.
      setPickedBill(null);
      if (bills.length <= 1) setTableId(null);
      void tables.reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Sends the table's kitchen tickets again, for a lost or jammed KOT. */
  async function reprintKot(order: Order) {
    const results = await printOrder(order, setup!, { kot: true, bill: false });
    if (results.length === 0) toast.info("No kitchen printer covers these foods");
    for (const r of results) {
      if (r.ok) toast.success(`Printed ${r.label}`);
      else toast.error(`${r.label}: ${r.error}`);
    }
  }

  async function placeOrder() {
    setBusy(true);
    try {
      const order = await api<Order & { addedItemIds: number[]; noCookCategories: string[] }>("/orders", {
        method: "POST",
        body: {
          type,
          tableId: dineIn ? tableId : null,
          orderId: dineIn ? (openOrder?.id ?? null) : null,
          newBill: dineIn && pickedBill === "new",
          customerName: customerName || null,
          customerPhone: customerPhone || null,
          discount: discountPaise,
          paymentMode,
          items: cart.map((l) => ({ menuItemId: l.menuItemId, qty: l.qty, notes: l.notes || null })),
        },
      });
      toast.success(dineIn ? `Sent to the kitchen for table ${tableMark(order.tableNo, order.billLabel)}` : `Order #${order.orderNo} sent to the kitchen`);
      reset();
      void tables.reload();
      if (order.noCookCategories.length) {
        toast.warning(`No cook is assigned to ${order.noCookCategories.join(", ")}`, {
          description: "Those foods won't show on any kitchen screen. Give a cook that category in Staff logins.",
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
      <EmptyState title="Your menu is empty" action={<Button asChild><a href="#/menu">Add menu items</a></Button>}>
        Add foods and give each one a category, then come back here to bill.
      </EmptyState>
    );
  }

  const missing =
    cart.length === 0
      ? "Add items to start an order"
      : dineIn && !tableId
        ? "Pick a table"
        : needsBill
          ? "Pick which bill"
          : null;

  return (
    <div className="-mx-4 -my-5 grid grid-cols-[minmax(0,1fr)] sm:-mx-6 lg:-mx-8 lg:-my-7 lg:h-svh lg:grid-cols-[1fr_400px]">
      {/* Menu */}
      <section className="flex min-h-0 flex-col px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold sm:text-3xl">Billing</h1>
          <div className="relative w-full sm:ml-auto sm:w-72">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" placeholder="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {[{ id: "all" as const, name: "All" }, ...categories].map((c) => (
            <button
              key={c.id}
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                categoryId === c.id ? "border-ink bg-ink text-white" : "bg-card hover:border-ink/40",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3 pb-6 sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))] lg:overflow-y-auto lg:pr-1">
          {visible.map((m) => {
            const qty = qtyInOrder(m.id);
            return (
              <div
                key={m.id}
                className={cn(
                  "relative flex min-h-28 flex-col justify-between rounded-lg border bg-card p-3 text-left transition",
                  qty > 0 && "border-ink shadow-md",
                  !m.isAvailable && "opacity-45",
                )}
                style={{ boxShadow: `inset 0 3px 0 ${categoryColor(m.categoryId)}` }}
              >
                <span className="flex items-start gap-1.5 text-sm font-medium leading-snug">
                  <span
                    className={cn("mt-1 size-2.5 shrink-0 rounded-[2px] border", m.isVeg ? "border-basil" : "border-chili")}
                    title={m.isVeg ? "Veg" : "Non-veg"}
                  >
                    <span className={cn("m-[2px] block size-1 rounded-full", m.isVeg ? "bg-basil" : "bg-chili")} />
                  </span>
                  {m.name}
                </span>
                <span className="mt-2 flex items-center justify-between gap-2">
                  <span className="tabular text-sm">{formatMoney(m.price)}</span>
                  {!m.isAvailable ? (
                    <span className="text-xs text-muted-foreground">Sold out</span>
                  ) : qty === 0 ? (
                    <button
                      onClick={() => add(m)}
                      className="inline-flex items-center gap-1 rounded-md border border-ink px-3 py-1.5 font-sans text-sm font-semibold hover:bg-ink hover:text-white"
                      aria-label={`Add ${m.name}`}
                    >
                      <Plus className="size-3.5" /> Add
                    </button>
                  ) : (
                    <span className="inline-flex items-center overflow-hidden rounded-md bg-ink font-sans text-white">
                      <button onClick={() => removeOne(m)} className="p-2 hover:bg-white/15" aria-label={`Remove one ${m.name}`}>
                        <Minus className="size-4" />
                      </button>
                      <span className="tabular min-w-6 text-center text-sm font-semibold" aria-live="polite">
                        {qty}
                      </span>
                      <button onClick={() => add(m)} className="p-2 hover:bg-white/15" aria-label={`Add one more ${m.name}`}>
                        <Plus className="size-4" />
                      </button>
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Phones: the order ticket sits below the menu, so offer a jump to it. */}
      {cart.length > 0 && (
        <button
          onClick={() => document.getElementById("order-ticket")?.scrollIntoView({ behavior: "smooth" })}
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white shadow-lg lg:hidden"
        >
          View order · {cart.reduce((n, l) => n + l.qty, 0)} items · {formatMoney(total)}
        </button>
      )}

      {/* Order ticket */}
      <aside id="order-ticket" className="flex min-h-0 flex-col border-t bg-steel/60 p-4 sm:p-5 lg:border-l lg:border-t-0">
        <div className="ticket flex min-h-[420px] flex-1 flex-col px-5 pt-4 lg:min-h-0" style={{ ["--ticket-accent" as string]: "var(--color-ink)" }}>
          <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1 font-sans">
            {ORDER_TYPES.map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                className={cn("rounded px-2 py-1.5 text-sm", type === t ? "bg-card font-semibold shadow-sm" : "text-muted-foreground")}
              >
                {ORDER_TYPE_LABEL[t]}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 font-sans">
            {type === "dine_in" &&
              (tables.data?.length === 0 ? (
                <a href="#/tables" className="col-span-2 rounded-md bg-turmeric-soft px-3 py-2 text-sm">
                  No tables yet. <span className="font-semibold underline">Add tables</span>
                </a>
              ) : (
              <NativeSelect
                className="w-full"
                value={tableId ?? ""}
                onChange={(e) => {
                  setTableId(Number(e.target.value) || null);
                  setPickedBill(null);
                }}
                aria-label="Table"
              >
                <NativeSelectOption value="">Pick a table</NativeSelectOption>
                {(tables.data ?? []).map((t) => (
                  <NativeSelectOption key={t.id} value={t.id}>
                    {t.name}
                    {t.orders.length
                      ? ` · ${t.orders.length > 1 ? `${t.orders.length} bills` : "open"} ${formatMoney(t.orders.reduce((s, o) => s + o.total, 0))}`
                      : " · free"}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              ))}
            {/* autoComplete off: browsers would otherwise fill in the cashier's own details. */}
            <Input placeholder="Name (optional)" autoComplete="off" value={customerName} onChange={(e) => setCustomerName(e.target.value)} aria-label="Customer name, optional" />
            {type !== "dine_in" &&
              (askPhone ? (
                <Input
                  type="tel"
                  placeholder="Phone (optional)"
                  autoComplete="off"
                  autoFocus
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  aria-label="Customer phone, optional"
                />
              ) : (
                <button type="button" className="justify-self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setAskPhone(true)}>
                  + Add phone (optional)
                </button>
              ))}
          </div>

          {bills.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5 font-sans" role="group" aria-label="Which bill">
              {bills.map((o) => (
                <button
                  key={o.id}
                  aria-pressed={openOrder?.id === o.id}
                  onClick={() => setPickedBill(o.id)}
                  className={cn("rounded-md border px-2.5 py-1 text-sm", openOrder?.id === o.id ? "border-ink bg-ink text-white" : "bg-card")}
                >
                  {billName(o)} <span className="tabular text-xs">{formatMoney(o.total)}</span>
                </button>
              ))}
              <button
                aria-pressed={pickedBill === "new"}
                onClick={() => setPickedBill("new")}
                className={cn("inline-flex items-center gap-1 rounded-md border border-dashed px-2.5 py-1 text-sm", pickedBill === "new" ? "border-ink bg-ink text-white" : "border-ink/30")}
              >
                <Plus className="size-3.5" /> New bill
              </button>
            </div>
          )}

          <hr className="ticket-rule my-3" />

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {dineIn && openOrder && (
              <div className="mb-3">
                <p className="mb-1 flex items-baseline justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <span>On table {tableMark(openOrder.tableNo, openOrder.billLabel)} · #{openOrder.orderNo}</span>
                  <EditBillButton key={openOrder.id} orderId={openOrder.id} size="sm" variant="outline" className="h-7 font-sans normal-case tracking-normal">
                    <Pencil /> Edit
                  </EditBillButton>
                  <span>{formatMoney(openOrder.total)}</span>
                </p>
                <ul className="space-y-0.5">
                  {openOrder.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 text-muted-foreground">
                      <ColorDot color={categoryColor(i.categoryId)} />
                      <span className="min-w-0 flex-1 truncate">
                        {i.qty} × {i.name}
                      </span>
                      <span className="font-sans text-[11px] uppercase">{ITEM_STATUS[i.status]}</span>
                      <span className="w-20 text-right">{formatMoney(i.price * i.qty)}</span>
                    </li>
                  ))}
                </ul>
                <hr className="ticket-rule mt-3" />
                <p className="mt-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Adding now</p>
              </div>
            )}
            {lines.length === 0 && <p className="py-10 text-center text-muted-foreground">Tap dishes to add them</p>}
            {lines.map((l, i) => (
              <div key={i}>
                <div className="flex items-center gap-2">
                  <ColorDot color={categoryColor(l.item.categoryId)} />
                  <span className="min-w-0 flex-1 truncate">{l.item.name}</span>
                  <button className="rounded p-1 hover:bg-muted" onClick={() => change(i, { qty: l.qty - 1 })} aria-label="Less">
                    <Minus className="size-3.5" />
                  </button>
                  <span className="w-5 text-center">{l.qty}</span>
                  <button className="rounded p-1 hover:bg-muted" onClick={() => change(i, { qty: l.qty + 1 })} aria-label="More">
                    <Plus className="size-3.5" />
                  </button>
                  <span className="w-20 text-right">{formatMoney(l.item.price * l.qty)}</span>
                  <button
                    className={cn("rounded p-1 hover:bg-muted", l.notes && "text-turmeric")}
                    onClick={() => setNoteFor(noteFor === i ? null : i)}
                    aria-label="Cooking note"
                  >
                    <StickyNote className="size-3.5" />
                  </button>
                </div>
                {noteFor === i && (
                  <div className="mt-1 flex gap-1 pl-4">
                    <Input
                      autoFocus
                      className="h-8 font-sans text-xs"
                      placeholder="e.g. less spicy, no onion"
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
            {!onTable && <Row label="Subtotal" value={formatMoney(subtotal)} />}
            {(!dineIn || onTable) && (
              <div className="flex items-center justify-between">
                <span>Discount ₹</span>
                <Input
                  className="h-7 w-24 text-right font-mono"
                  inputMode="decimal"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ""))}
                  aria-label="Discount in rupees"
                />
              </div>
            )}
            {/* A table shows one running total: what's on it plus whatever is being added. */}
            <div className="flex justify-between pt-1 text-lg font-bold">
              <span>{onTable ? "Table total" : "Total"}</span>
              <span>{formatMoney(onTable ? tableTotal : total)}</span>
            </div>
          </div>
          {(!dineIn || openOrder) && (
          <div className="mt-3 grid grid-cols-3 gap-1 font-sans">
            {PAYMENT_MODES.map((m) => (
              <button
                key={m}
                onClick={() => setPaymentMode(m)}
                className={cn("rounded border py-1.5 text-sm uppercase", paymentMode === m ? "border-ink bg-ink text-white" : "bg-card")}
              >
                {m}
              </button>
            ))}
          </div>
          )}
          {onTable && paymentMode === "upi" && (
            <div className="mt-2 space-y-1 font-sans text-sm">
              <div className="flex items-center justify-between">
                <span>Cash part ₹</span>
                <Input
                  className="h-7 w-24 text-right font-mono"
                  inputMode="decimal"
                  placeholder="0"
                  value={cashPart}
                  onChange={(e) => setCashPart(e.target.value.replace(/[^\d.]/g, ""))}
                  aria-label="Amount paid in cash"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Cash {formatMoney(splitCash)} · UPI {formatMoney(splitUpi)}
              </p>
            </div>
          )}
          <div className="mb-2 mt-3 flex gap-5 font-sans text-sm">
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
        {dineIn && openOrder && (
          <div className="mt-3 space-y-2 font-sans">
            {stillCooking.length > 0 && (
              <p className="rounded bg-turmeric-soft px-2 py-1.5 text-xs">
                {stillCooking.map((i) => i.name).join(", ")} still in the kitchen. You can settle once it's ready.
              </p>
            )}
            {cart.length > 0 && (
              <p className="rounded bg-turmeric-soft px-2 py-1.5 text-xs">
                Send the items you just added to the kitchen before settling, or they won't be on the bill.
              </p>
            )}
            <Button
              size="lg"
              className="h-12 w-full text-base"
              disabled={busy || stillCooking.length > 0 || cart.length > 0}
              onClick={() => settleTable(openOrder)}
            >
              <ReceiptText /> Settle {tableMark(openOrder.tableNo, openOrder.billLabel)} · {formatMoney(tablePayable)}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => printTableBill(openOrder)}>
                <Printer /> Print bill
              </Button>
              <Button variant="outline" onClick={() => reprintKot(openOrder)}>
                <Printer /> Reprint KOT
              </Button>
            </div>
          </div>
        )}
        {/* With a table picked, the send button only appears once there's something to send. */}
        {(cart.length > 0 || !(dineIn && tableId)) && (
          <Button size="lg" className="mt-4 h-12 text-base" disabled={busy || !!missing} onClick={placeOrder}>
            {busy ? "Sending…" : (missing ?? (dineIn ? `Send to kitchen · ${formatMoney(total)}` : `Place order · ${formatMoney(total)}`))}
          </Button>
        )}
      </aside>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
