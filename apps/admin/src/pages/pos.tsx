import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { ArrowLeft, Minus, Pencil, Plus, Printer, ReceiptText, Search, StickyNote, X } from "lucide-react";
import { EditBillButton } from "../components/edit-bill";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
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
import { useBootstrap, useSession } from "../lib/session";
import { printOrder } from "../lib/print";
import { isOffline, nextOfflineNumber, offlineCapable, queueBill, setOnline, useOnline } from "../lib/offline";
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

/** One customer's bill in progress. Several can be held at once, each in its own tab. */
interface Draft {
  id: number;
  cart: CartLine[];
  noteFor: number | null;
  type: OrderType;
  tableId: number | null;
  pickedBill: number | "new" | null;
  customerName: string;
  customerPhone: string;
  askPhone: boolean;
  discount: string;
  paymentMode: PaymentMode;
  cashPart: string;
}

/** Billing starts as a takeaway; picking Dine-in is for the occasional table. */
const newDraft = (id: number, over: Partial<Draft> = {}): Draft => ({
  id,
  cart: [],
  noteFor: null,
  type: "takeaway",
  tableId: null,
  pickedBill: null,
  customerName: "",
  customerPhone: "",
  askPhone: false,
  discount: "",
  paymentMode: "cash",
  cashPart: "",
  ...over,
});

interface Held {
  drafts: Draft[];
  active: number;
  next: number;
}

function loadHeld(key: string): Held | null {
  try {
    const h = JSON.parse(localStorage.getItem(key) ?? "null") as Held | null;
    if (!h || !Array.isArray(h.drafts) || h.drafts.length === 0 || !h.drafts.every((d) => d && Array.isArray(d.cart))) return null;
    const top = Math.max(...h.drafts.map((d) => d.id));
    return { drafts: h.drafts.map((d) => newDraft(d.id, d)), active: h.drafts.some((d) => d.id === h.active) ? h.active : h.drafts[0]!.id, next: Math.max(h.next || 0, top + 1) };
  } catch {
    return null;
  }
}

export function PosPage() {
  const { data: setup } = useBootstrap();
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  /** Keyboard billing: which dish in the list is picked, and the dish whose quantity is being typed in its own card. */
  const [cursor, setCursor] = useState(0);
  const [qtyFor, setQtyFor] = useState<{ id: number; text: string } | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  /** Phones: the order slides in from the right over the menu, full width. */
  const [cartOpen, setCartOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const online = useOnline();
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  // Several customers can be on hold at once, one tab each. They're kept in this browser so a held bill survives leaving the page.
  const storeKey = `rms.pos.held.${user?.restaurantId ?? 0}.${user?.id ?? 0}`;
  const [start] = useState(() => {
    const saved = loadHeld(storeKey);
    const fromTable = Number(params.get("table")) || null;
    if (!fromTable) return saved ?? { drafts: [newDraft(1)], active: 1, next: 2 };
    // Opened from Tables: a bill for that table, beside whatever is on hold.
    const base = saved ?? { drafts: [], active: 0, next: 1 };
    const draft = newDraft(base.next, { type: "dine_in", tableId: fromTable, pickedBill: params.get("bill") === "new" ? "new" : Number(params.get("bill")) || null });
    return { drafts: [...base.drafts, draft], active: draft.id, next: base.next + 1 };
  });
  const [drafts, setDrafts] = useState<Draft[]>(start.drafts);
  const [activeId, setActiveId] = useState(start.active);
  const nextId = useRef(start.next);
  useEffect(() => {
    try {
      localStorage.setItem(storeKey, JSON.stringify({ drafts, active: activeId, next: nextId.current }));
    } catch {
      // storage unavailable: the bills just aren't kept across reloads
    }
  }, [drafts, activeId, storeKey]);
  const draft = drafts.find((d) => d.id === activeId) ?? drafts[0]!;
  /** A setter for one field of the bill that's on screen. */
  function field<K extends keyof Draft>(key: K) {
    return (v: Draft[K] | ((prev: Draft[K]) => Draft[K])) =>
      setDrafts((ds) => ds.map((d) => (d.id === draft.id ? { ...d, [key]: typeof v === "function" ? (v as (p: Draft[K]) => Draft[K])(d[key]) : v } : d)));
  }
  const { cart, noteFor, type, tableId, pickedBill, customerName, customerPhone, askPhone, discount, paymentMode, cashPart } = draft;
  const setCart = field("cart");
  const setNoteFor = field("noteFor");
  const setType = field("type");
  const setTableId = field("tableId");
  /** Which of the table's bills, or a new one; null picks the only one. */
  const setPickedBill = field("pickedBill");
  const setCustomerName = field("customerName");
  const setCustomerPhone = field("customerPhone");
  /** The phone box only appears when asked for: most bills don't need a number. */
  const setAskPhone = field("askPhone");
  const setDiscount = field("discount");
  const setPaymentMode = field("paymentMode");
  const setCashPart = field("cashPart");
  // The kitchen ticket and (for takeaway) the bill always print when a printer is set up for them.
  // With nobody to cook or pack, a bill is only a bill: no kitchen ticket, nothing live.
  const printKot = setup!.hasKitchen !== false;
  const printBill = true;
  const [busy, setBusy] = useState(false);

  const { categories, menuItems } = setup!;
  const tables = useApi<TableStatus[]>("/tables/status");
  const byId = useMemo(() => new Map(menuItems.map((m) => [m.id, m])), [menuItems]);
  const categoryColor = (id: number | null) => categories.find((c) => c.id === id)?.color ?? "#9aa0a6";

  const needle = query.trim().toLowerCase();
  const byNumber = /^\d+$/.test(needle);
  /** How well a dish matches what was typed (lower is better, -1 is no match): its number first, then its name. */
  const rank = (m: MenuItem) => {
    const code = m.code == null ? "" : String(m.code);
    const name = m.name.toLowerCase();
    if (byNumber && code === needle) return 0;
    if (byNumber && code.startsWith(needle)) return 1;
    if (name.startsWith(needle)) return 2;
    if (name.includes(needle)) return 3;
    return -1;
  };
  // A search looks through every category; the best match comes first, so Enter picks the dish most likely meant.
  const visible = menuItems
    .filter((m) => (needle ? rank(m) >= 0 : categoryId === "all" || m.categoryId === categoryId))
    .sort((a, b) => (needle ? rank(a) - rank(b) : 0));
  const picked = visible[Math.min(cursor, Math.max(visible.length - 1, 0))];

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

  /** Puts several of a dish in at once (the quantity typed on the keyboard). */
  function addMany(item: MenuItem, n: number) {
    if (!item.isAvailable || n < 1) return;
    setCart((c) => {
      const found = c.find((l) => l.menuItemId === item.id && !l.notes);
      if (found) return c.map((l) => (l === found ? { ...l, qty: Math.min(l.qty + n, 99) } : l));
      return [...c, { menuItemId: item.id, qty: Math.min(n, 99), notes: "" }];
    });
  }

  /** Asks how many of the picked dish, right in its card. */
  function askQuantity(item: MenuItem | undefined) {
    if (!item || !item.isAvailable) return;
    setQtyFor({ id: item.id, text: "1" });
  }

  function confirmQuantity(item: MenuItem) {
    const n = parseInt(qtyFor?.text ?? "", 10);
    setQtyFor(null);
    if (n >= 1) addMany(item, n);
    // Ready for the next dish: the search is cleared and typing starts it again.
    setQuery("");
    setCursor(0);
    setTimeout(() => searchRef.current?.focus(), 0);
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

  /** Puts this bill on hold and starts another for the next customer. */
  function addTab() {
    const id = nextId.current++;
    setDrafts((ds) => [...ds, newDraft(id)]);
    setActiveId(id);
  }

  /** Drops a held bill. The last one left is emptied, not removed. */
  function closeTab(id: number, ask = true) {
    const d = drafts.find((x) => x.id === id);
    if (!d) return;
    const items = d.cart.reduce((n, l) => n + l.qty, 0);
    if (ask && items > 0 && !confirm(`Discard this bill? Its ${items} ${items === 1 ? "item hasn't" : "items haven't"} been sent to the kitchen.`)) return;
    if (drafts.length === 1) {
      const fresh = nextId.current++;
      setDrafts([newDraft(fresh)]);
      setActiveId(fresh);
      return;
    }
    const at = drafts.findIndex((x) => x.id === id);
    const rest = drafts.filter((x) => x.id !== id);
    setDrafts(rest);
    if (id === activeId) setActiveId(rest[Math.max(0, at - 1)]!.id);
  }

  /** What the tab says: the customer's name, else their table, else a number. */
  function tabName(d: Draft, position: number) {
    const table = d.type === "dine_in" ? tables.data?.find((t) => t.id === d.tableId)?.name : null;
    return d.customerName.trim() || (table ? `Table ${table}` : `Bill ${position + 1}`);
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

  /** The server can't be reached: the bill is made, printed and kept on this computer until it can be sent. */
  async function saveOffline() {
    const number = nextOfflineNumber();
    const now = new Date().toISOString();
    const order: Order = {
      id: -number,
      orderNo: number,
      type: "takeaway",
      status: "completed",
      tableId: null,
      tableNo: null,
      billLabel: null,
      customerName: customerName || null,
      customerPhone: customerPhone || null,
      customerAddress: null,
      notes: null,
      subtotal,
      tax: 0,
      discount: discountPaise,
      total,
      paymentMode,
      paidCash: paymentMode === "cash" ? total : 0,
      paidUpi: paymentMode === "upi" ? total : 0,
      createdAt: now,
      completedAt: now,
      items: lines.map((l, i) => ({
        id: -(i + 1),
        orderId: -number,
        menuItemId: l.menuItemId,
        categoryId: l.item.categoryId,
        name: l.item.name,
        price: l.item.price,
        qty: l.qty,
        notes: l.notes || null,
        status: "served",
        round: 1,
        startedAt: null,
        doneAt: now,
        servedAt: now,
        createdAt: now,
      })),
    };
    queueBill({
      restaurantId: setup!.restaurant.id,
      number,
      order,
      body: {
        type: "takeaway",
        customerName: customerName || null,
        customerPhone: customerPhone || null,
        discount: discountPaise,
        paymentMode: paymentMode as "cash" | "upi" | "card",
        items: cart.map((l) => ({ menuItemId: l.menuItemId, qty: l.qty, notes: l.notes || null })),
      },
    });
    toast.success(`Bill ${number} saved on this computer`, { description: "It will be sent when the internet is back." });
    closeTab(draft.id, false);
    setCartOpen(false);
    const results = await printOrder(order, setup!, { kot: false, bill: printBill });
    for (const r of results.filter((r) => !r.ok)) toast.error(`${r.label}: ${r.error}`);
  }

  async function placeOrder() {
    setBusy(true);
    try {
      if (offlineCapable && !dineIn && !online) return await saveOffline();
      let order: Order & { addedItemIds: number[]; noCookCategories: string[] };
      try {
        order = await api<Order & { addedItemIds: number[]; noCookCategories: string[] }>("/orders", {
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
      } catch (e) {
        // Lost the connection: a takeaway is saved here instead of lost.
        if (offlineCapable && !dineIn && isOffline(e)) {
          setOnline(false);
          return await saveOffline();
        }
        throw e;
      }
      const kitchen = setup!.hasKitchen !== false;
      toast.success(
        dineIn
          ? kitchen
            ? `Sent to the kitchen for table ${tableMark(order.tableNo, order.billLabel)}`
            : `Added to table ${tableMark(order.tableNo, order.billLabel)}`
          : kitchen
            ? `Order #${order.orderNo} sent to the kitchen`
            : `Bill #${order.orderNo} saved`,
      );
      if (params.has("table")) setParams({}, { replace: true });
      closeTab(draft.id, false);
      setCartOpen(false);
    setCartOpen(false);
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

  // Keyboard billing. Type anywhere to search, Enter asks how many, Ctrl+S (or Shift+S) saves and prints the bill.
  const keys = useRef({ query: "", qtyAsked: false, hasCart: false, save: () => {} });
  useEffect(() => {
    // On a computer with a keyboard, typing starts a search straight away.
    if (offlineCapable || window.matchMedia("(pointer: fine)").matches) searchRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const k = keys.current;
      const target = e.target as HTMLElement;
      const inOtherField = !!target.closest?.("input, textarea, select, [contenteditable]") && target !== searchRef.current;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      // Shift+S saves too, but only when it can't be the first letter of a dish being searched for.
      const shiftS = e.shiftKey && plain && e.key === "S" && !k.query && !k.qtyAsked && k.hasCart && !inOtherField;
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") || shiftS) {
        e.preventDefault();
        k.save();
        return;
      }
      if (inOtherField || !plain || e.key.length !== 1 || e.target === searchRef.current) return;
      e.preventDefault();
      setQuery((q) => q + e.key);
      setCursor(0);
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (picked && searchFocused) document.getElementById(`dish-${picked.id}`)?.scrollIntoView({ block: "nearest" });
  }, [picked?.id, searchFocused]);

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
      : dineIn && offlineCapable && !online
        ? "Tables need the internet: use Takeaway"
        : dineIn && !tableId
        ? "Pick a table"
        : needsBill
          ? "Pick which bill"
          : null;
  keys.current = {
    query,
    qtyAsked: qtyFor !== null,
    hasCart: cart.length > 0,
    save() {
      if (busy) return;
      // A quantity still being typed in the cart counts: finish it first, then save.
      const typing = document.activeElement;
      if (typing instanceof HTMLInputElement && typing !== searchRef.current && typing.dataset.qty) {
        typing.blur();
        setTimeout(() => keys.current.save(), 30);
        return;
      }
      if (missing) toast.info(missing);
      else void placeOrder();
    },
  };

  return (
    <div className="-mx-4 -my-5 grid grid-cols-[minmax(0,1fr)] sm:-mx-6 lg:-mx-8 lg:-my-7 lg:h-svh lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* Menu */}
      <section className="flex min-h-0 flex-col px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        {/* One tab per customer on hold. */}
        <div className="-mt-1 mb-3 flex items-stretch gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Bills on hold">
          {drafts.map((d, position) => {
            const count = d.cart.reduce((n, l) => n + l.qty, 0);
            const worth = d.cart.reduce((n, l) => n + (byId.get(l.menuItemId)?.price ?? 0) * l.qty, 0);
            const active = d.id === draft.id;
            return (
              <div key={d.id} className={cn("flex shrink-0 items-center rounded-lg border text-sm", active ? "border-ink bg-ink text-white" : "bg-card")}>
                <button role="tab" aria-selected={active} onClick={() => setActiveId(d.id)} className="flex items-baseline gap-2 py-1.5 pl-3 pr-1.5 text-left">
                  <span className="max-w-32 truncate font-semibold">{tabName(d, position)}</span>
                  {count > 0 && (
                    <span className={cn("tabular text-xs", active ? "text-white/80" : "text-muted-foreground")}>
                      {count} · {formatMoney(worth)}
                    </span>
                  )}
                </button>
                {(drafts.length > 1 || count > 0) && (
                  <button onClick={() => closeTab(d.id)} className={cn("mr-1 rounded p-1", active ? "hover:bg-white/15" : "hover:bg-muted")} aria-label={`Close ${tabName(d, position)}`}>
                    <X className="size-3.5" />
                  </button>
                )}
                {drafts.length === 1 && count === 0 && <span className="pr-2" />}
              </div>
            );
          })}
          <button onClick={addTab} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-ink/40 px-3 text-sm font-semibold hover:bg-card" title="Keep this bill on hold and start one for the next customer">
            <Plus className="size-4" /> New bill
          </button>
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold sm:text-3xl">Billing</h1>
          <div className="relative w-full sm:ml-auto sm:w-72">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              className="pl-8"
              placeholder="Dish name or number, Enter to add"
              autoComplete="off"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  askQuantity(picked);
                } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                  e.preventDefault();
                  setCursor((c) => Math.min(c + 1, visible.length - 1));
                } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  setCursor((c) => Math.max(c - 1, 0));
                } else if (e.key === "Delete" || e.key === "Escape") {
                  // Clears the search, ready for the next dish.
                  setQuery("");
                  setCursor(0);
                }
              }}
            />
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
                id={`dish-${m.id}`}
                className={cn(
                  "relative flex min-h-28 flex-col justify-between rounded-lg border bg-card p-3 text-left transition",
                  qty > 0 && "border-ink shadow-md",
                  !m.isAvailable && "opacity-45",
                  // The dish Enter will pick: the first match until the arrow keys move it.
                  picked?.id === m.id && (searchFocused || qtyFor?.id === m.id) && "ring-2 ring-turmeric ring-offset-1",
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
                  {m.code != null && <span className="tabular ml-auto shrink-0 rounded bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">{m.code}</span>}
                </span>
                <span className="mt-2 flex items-center justify-between gap-2">
                  <span className="tabular text-sm">{formatMoney(m.price)}</span>
                  {qtyFor?.id === m.id ? (
                    <span className="inline-flex items-center gap-1.5 font-sans">
                      <input
                        autoFocus
                        aria-label={`How many ${m.name}`}
                        inputMode="numeric"
                        value={qtyFor.text}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setQtyFor({ id: m.id, text: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            confirmQuantity(m);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setQtyFor(null);
                            setTimeout(() => searchRef.current?.focus(), 0);
                          }
                        }}
                        className="tabular w-12 rounded-md border-2 border-turmeric bg-white px-1 py-1 text-center text-base font-semibold outline-none"
                      />
                      <span className="text-xs text-muted-foreground">Enter</span>
                    </span>
                  ) : !m.isAvailable ? (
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

      {/* Phones: the order opens over the menu, sliding in from the right. */}
      {cart.length > 0 && !cartOpen && (
        <button
          onClick={() => setCartOpen(true)}
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white shadow-lg lg:hidden"
        >
          View order · {cart.reduce((n, l) => n + l.qty, 0)} items · {formatMoney(total)}
        </button>
      )}

      {/* Order ticket */}
      <aside
        id="order-ticket"
        aria-hidden={cartOpen ? undefined : true}
        className={cn(
          "flex min-h-0 flex-col bg-card px-3 pb-3 pt-2 lg:border-l",
          // Phones: a full-screen panel off to the right until View order brings it in. Computers: always beside the menu.
          "fixed inset-0 z-40 overflow-y-auto transition-[transform,visibility] duration-300 ease-out lg:visible lg:static lg:z-auto lg:translate-x-0 lg:overflow-visible lg:transition-none",
          cartOpen ? "visible translate-x-0" : "invisible translate-x-full",
        )}
      >
        <div className="mb-2 flex items-center gap-2 border-b pb-2 lg:hidden">
          <button onClick={() => setCartOpen(false)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-semibold hover:bg-muted" aria-label="Back to the menu">
            <ArrowLeft className="size-4" /> Menu
          </button>
          <span className="ml-auto text-sm text-muted-foreground">
            {cart.reduce((n, l) => n + l.qty, 0)} items · {formatMoney(total)}
          </span>
        </div>
        <div className="flex flex-1 flex-col lg:min-h-0">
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

          <hr className="ticket-rule my-2" />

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
                  <QtyBox value={l.qty} label={l.item.name} onCommit={(n) => change(i, { qty: n })} />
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

          <hr className="ticket-rule my-2" />
          {/* Subtotal and discount share a line; the total and how it's paid share the next. */}
          {(!onTable || !dineIn) && (
            <div className="flex items-center justify-between gap-2 text-sm">
              {!onTable ? (
                <span className="text-muted-foreground">
                  Subtotal <span className="tabular">{formatMoney(subtotal)}</span>
                </span>
              ) : (
                <span />
              )}
              {(!dineIn || onTable) && (
                <label className="flex items-center gap-1.5">
                  Discount ₹
                  <Input
                    className="h-7 w-20 text-right font-mono"
                    inputMode="decimal"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ""))}
                    aria-label="Discount in rupees"
                  />
                </label>
              )}
            </div>
          )}
          {onTable && (
            <div className="flex items-center justify-end gap-1.5 text-sm">
              <label className="flex items-center gap-1.5">
                Discount ₹
                <Input
                  className="h-7 w-20 text-right font-mono"
                  inputMode="decimal"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ""))}
                  aria-label="Discount in rupees"
                />
              </label>
            </div>
          )}
          {/* A table shows one running total: what's on it plus whatever is being added. */}
          <div className="mt-1.5 flex items-center justify-between gap-3">
            <div className="leading-tight">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{onTable ? "Table total" : "Total"}</p>
              <p className="tabular text-xl font-bold">{formatMoney(onTable ? tableTotal : total)}</p>
            </div>
            {(!dineIn || openOrder) && (
              <div className="grid grid-cols-3 gap-1 font-sans">
                {PAYMENT_MODES.map((m) => (
                  <button
                    key={m}
                    onClick={() => setPaymentMode(m)}
                    className={cn("rounded border px-2.5 py-1.5 text-xs uppercase", paymentMode === m ? "border-ink bg-ink text-white" : "bg-card")}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>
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

/** The cart's quantity, typed straight in. Enter or leaving the box applies it; 0 takes the dish off the bill. */
function QtyBox({ value, label, onCommit }: { value: number; label: string; onCommit: (qty: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  function commit() {
    const n = parseInt(text, 10);
    if (Number.isNaN(n)) setText(String(value));
    else if (n !== value) onCommit(Math.min(n, 99));
  }
  return (
    <input
      data-qty="1"
      inputMode="numeric"
      aria-label={`How many ${label}`}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 2))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          setText(String(value));
          e.currentTarget.blur();
        }
      }}
      className="tabular h-7 w-10 rounded-md border bg-white text-center text-sm font-semibold outline-none focus:border-turmeric focus:ring-2 focus:ring-turmeric/30"
    />
  );
}
