/**
 * Everything the voice assistant can do. Each tool goes through the ordinary API with the signed-in
 * user's token, so roles, feature switches and data limits apply exactly as they do on screen.
 * Reads run straight away; changes are prepared first and only carried out once confirmed.
 */
import {
  api,
  formatMoney,
  monthLabel,
  TAG_COLORS,
  type AttendanceDayRow,
  type Category,
  type Expense,
  type ExpenseSummary,
  type ExpenseTag,
  type FeatureKey,
  type MenuItem,
  type MonthlyProfit,
  type Order,
  type Paged,
  type Role,
  type SalarySheet,
  type SessionUser,
  type StaffMember,
  type TableStatus,
} from "@workspace/shared";
import type { Bootstrap } from "../lib/session";
import { todayIso } from "../lib/hooks";

export type Args = Record<string, unknown>;

/** A change waiting to be confirmed. */
export interface Plan {
  /** What will happen, in a sentence, for the screen and for reading aloud. */
  summary: string;
  /** Asks for a password on screen: never spoken, never sent to Gemini. */
  needsPassword?: boolean;
  execute(input: { password?: string }): Promise<unknown>;
}

interface Base {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
  roles: Role[];
  feature?: FeatureKey;
}
export type Tool = Base &
  (
    | { kind: "read"; run(args: Args): Promise<unknown> }
    // "sensitive" changes (money, logins, deleting) can only be confirmed by tapping the screen.
    | { kind: "write" | "sensitive"; prepare(args: Args, user: SessionUser): Promise<Plan> }
  );

/** A problem the assistant should hear about, usually something to ask the user. */
export class ToolProblem extends Error {}

const ALL: Role[] = ["owner", "manager", "cashier"];
const MANAGERS: Role[] = ["owner", "manager"];
const STAFF_ROLE_VALUES = ["manager", "cashier", "waiter", "cook", "packer"] as const;
const PAY_BY = ["cash", "upi", "card", "bank"] as const;
const BILL_BY = ["cash", "upi", "card"] as const;

// ---- JSON schema helpers ----

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const bool = (description: string) => ({ type: "boolean", description });
const oneOf = (values: readonly string[], description = "") => ({ type: "string", enum: values, description });
const list = (items: unknown, description: string) => ({ type: "array", items, description });
const params = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });
const dateParam = str("Date as YYYY-MM-DD; leave out for today");
const monthParam = str("Month as YYYY-MM; leave out for this month");

// ---- Argument helpers ----

const maybeText = (args: Args, key: string) => {
  const v = args[key];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};

function text(args: Args, key: string, ask: string): string {
  const v = maybeText(args, key);
  if (!v) throw new ToolProblem(`Missing ${key}. Ask the user: ${ask}`);
  return v;
}

const maybeAmount = (args: Args, key: string) => (Number(args[key]) > 0 ? Math.round(Number(args[key]) * 100) : 0);

function amount(args: Args, key: string, ask: string): number {
  const v = maybeAmount(args, key);
  if (!v) throw new ToolProblem(`Missing ${key}. Ask the user: ${ask}`);
  return v;
}

function choice<T extends string>(args: Args, key: string, values: readonly T[], ask: string): T {
  const v = String(args[key] ?? "").toLowerCase() as T;
  if (!values.includes(v)) throw new ToolProblem(`Missing ${key} (${values.join(", ")}). Ask the user: ${ask}`);
  return v;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const day = (args: Args, key = "date") => maybeText(args, key) ?? todayIso();
const month = (args: Args) => maybeText(args, "month") ?? todayIso().slice(0, 7);
const range = (args: Args) => ({ from: maybeText(args, "from") ?? `${todayIso().slice(0, 7)}-01`, to: maybeText(args, "to") ?? todayIso() });
const rupees = (paise: number) => paise / 100;

/** Finds one record by the name the user said; asks when none or several match. */
function find<T>(items: T[], nameOf: (item: T) => string, said: string, what: string): T {
  const wanted = said.trim().toLowerCase();
  const exact = items.filter((i) => nameOf(i).toLowerCase() === wanted);
  const matches = exact.length ? exact : items.filter((i) => nameOf(i).toLowerCase().includes(wanted));
  if (matches.length === 1) return matches[0]!;
  if (matches.length > 1) throw new ToolProblem(`Several ${what}s match "${said}": ${matches.map(nameOf).join(", ")}. Ask which one.`);
  throw new ToolProblem(`No ${what} called "${said}". Existing: ${items.slice(0, 40).map(nameOf).join(", ") || "none"}.`);
}

const bootstrap = () => api<Bootstrap>("/bootstrap");
const findFood = async (name: string) => find((await bootstrap()).menuItems, (m: MenuItem) => m.name, name, "food");
const findCategory = (categories: Category[], name: string) => find(categories, (c) => c.name, name, "category");
const findCategories = (categories: Category[], names: unknown) => strings(names).map((n) => findCategory(categories, n));
const findStaff = async (name: string) => find(await api<StaffMember[]>("/staff"), (s) => s.name, name, "staff member");
const findSalaryRow = async (m: string, name: string) => find((await api<SalarySheet>(`/salaries?month=${m}`)).rows, (r) => r.name, name, "staff member");

/** "3" or "table 3" mean table T3. */
async function findTable(said: string) {
  const bare = said.trim().replace(/^table\s*/i, "");
  return find(await api<TableStatus[]>("/tables/status"), (t) => t.name, /^\d+$/.test(bare) ? `T${bare}` : bare, "table");
}

async function findOrder(orderNo: unknown) {
  const n = Number(orderNo);
  if (!n) throw new ToolProblem("Missing orderNo. Ask the user for the order number.");
  const order =
    (await api<Order[]>("/orders?status=active")).find((o) => o.orderNo === n) ??
    (await api<Order[]>(`/orders?date=${todayIso()}`)).find((o) => o.orderNo === n);
  if (!order) throw new ToolProblem(`No open order, or order from today, numbered ${n}.`);
  return order;
}

const briefOrder = (o: Order) => ({
  orderNo: o.orderNo,
  type: o.type,
  table: o.tableNo,
  status: o.status,
  totalRupees: rupees(o.total),
  payment: o.paymentMode,
  items: o.items.map((i) => ({ food: i.name, qty: i.qty, status: i.status })),
});

const PAGES = {
  billing: "/pos",
  tables: "/tables",
  live_orders: "/orders",
  expenses: "/expenses",
  attendance_salaries: "/payroll",
  sales_report: "/dashboard",
  menu: "/menu",
  printers: "/printers",
  staff: "/staff",
  restaurant: "/settings",
} as const;

export const TOOLS: Tool[] = [
  // ---- Looking things up ----
  {
    name: "get_overview",
    description: "The restaurant's name, food categories, tables and which features are on.",
    roles: ALL,
    kind: "read",
    run: async () => {
      const b = await bootstrap();
      return { restaurant: b.restaurant.name, categories: b.categories.map((c) => c.name), tables: b.tables.map((t) => t.name), features: b.features };
    },
  },
  {
    name: "list_menu",
    description: "Foods with prices, categories and whether they are available.",
    parameters: params({ category: str("Only this category") }),
    roles: ALL,
    kind: "read",
    run: async (a) => {
      const b = await bootstrap();
      const wanted = maybeText(a, "category");
      const only = wanted ? findCategory(b.categories, wanted) : null;
      return b.menuItems
        .filter((m) => !only || m.categoryId === only.id)
        .map((m) => ({ food: m.name, priceRupees: rupees(m.price), category: b.categories.find((c) => c.id === m.categoryId)?.name ?? null, available: m.isAvailable, veg: m.isVeg }));
    },
  },
  {
    name: "get_tables",
    description: "What is at every table now: empty, or its open order.",
    roles: ALL,
    feature: "tables",
    kind: "read",
    run: async () => (await api<TableStatus[]>("/tables/status")).map((t) => ({ table: t.name, seats: t.seats, order: t.order ? briefOrder(t.order) : null })),
  },
  {
    name: "list_orders",
    description: "Open orders, or every order of one date.",
    parameters: params({ date: str("YYYY-MM-DD to list that day's orders; leave out for open orders") }),
    roles: ALL,
    feature: "billing",
    kind: "read",
    run: async (a) => (await api<Order[]>(maybeText(a, "date") ? `/orders?date=${maybeText(a, "date")}` : "/orders?status=active")).map(briefOrder),
  },
  {
    name: "daily_sales_report",
    description: "One day's sales, expenses, orders, payment split, best sellers and sales by category. Amounts are in paise (100 paise = 1 rupee).",
    parameters: params({ date: dateParam }),
    roles: MANAGERS,
    feature: "reports",
    kind: "read",
    run: async (a) => {
      const [report, b] = await Promise.all([
        api<Record<string, unknown> & { byCategory: { categoryId: number | null }[] }>(`/reports/summary?date=${day(a)}`),
        bootstrap(),
      ]);
      return { date: day(a), ...report, byCategory: report.byCategory.map((c) => ({ ...c, category: b.categories.find((x) => x.id === c.categoryId)?.name ?? "No category" })) };
    },
  },
  {
    name: "monthly_profit_report",
    description: "Month by month: sales, expenses, salaries paid and pending, and profit. Amounts are in paise (100 paise = 1 rupee).",
    parameters: params({ months: num("How many months back including this one, 1 to 24") }),
    roles: MANAGERS,
    feature: "reports",
    kind: "read",
    run: (a) => api<MonthlyProfit[]>(`/reports/monthly?months=${Math.min(24, Math.max(1, Math.floor(Number(a.months)) || 3))}`),
  },
  {
    name: "list_expenses",
    description: "Expenses between two dates, with their ids. Defaults to this month.",
    parameters: params({ from: str("YYYY-MM-DD"), to: str("YYYY-MM-DD"), tag: str("Only this tag") }),
    roles: ALL,
    feature: "expenses",
    kind: "read",
    run: async (a) => {
      const tags = await api<ExpenseTag[]>("/expense-tags");
      const wanted = maybeText(a, "tag");
      const tag = wanted ? find(tags, (t) => t.name, wanted, "expense tag") : null;
      const { from, to } = range(a);
      const page = await api<Paged<Expense>>(`/expenses?from=${from}&to=${to}${tag ? `&tagId=${tag.id}` : ""}&pageSize=100`);
      return {
        from,
        to,
        total: page.total,
        shown: page.items.length,
        expenses: page.items.map((e) => ({ id: e.id, date: e.spentOn, rupees: rupees(e.amount), tag: tags.find((t) => t.id === e.tagId)?.name ?? null, paidTo: e.vendor, note: e.note, paidBy: e.paymentMode })),
      };
    },
  },
  {
    name: "expense_summary",
    description: "Total spend, spend per tag and per day, sales and net between two dates. Amounts are in paise (100 paise = 1 rupee).",
    parameters: params({ from: str("YYYY-MM-DD"), to: str("YYYY-MM-DD") }),
    roles: MANAGERS,
    feature: "expenses",
    kind: "read",
    run: async (a) => {
      const { from, to } = range(a);
      const [s, tags] = await Promise.all([api<ExpenseSummary>(`/expenses/summary?from=${from}&to=${to}`), api<ExpenseTag[]>("/expense-tags")]);
      return { from, to, ...s, byTag: s.byTag.map((t) => ({ ...t, tag: tags.find((x) => x.id === t.tagId)?.name ?? "Untagged" })) };
    },
  },
  {
    name: "list_staff",
    description: "Staff logins with roles and whether they can sign in.",
    roles: MANAGERS,
    feature: "staff",
    kind: "read",
    run: async () => {
      const [staff, b] = await Promise.all([api<StaffMember[]>("/staff"), bootstrap()]);
      return staff.map((s) => ({ name: s.name, email: s.email, role: s.role, active: s.isActive, categories: s.categoryIds.map((id) => b.categories.find((c) => c.id === id)?.name) }));
    },
  },
  {
    name: "get_attendance",
    description: "Who is present, absent, on leave or not marked on a day.",
    parameters: params({ date: dateParam }),
    roles: MANAGERS,
    feature: "payroll",
    kind: "read",
    run: async (a) =>
      (await api<AttendanceDayRow[]>(`/attendance?day=${day(a)}`)).map((r) => ({ name: r.name, status: r.record?.status ?? "not marked", checkedIn: r.record?.checkInAt, checkedOut: r.record?.checkOutAt })),
  },
  {
    name: "salary_sheet",
    description: "A month's salaries: rate, attendance, amount earned and whether paid. Amounts are in paise (100 paise = 1 rupee).",
    parameters: params({ month: monthParam }),
    roles: MANAGERS,
    feature: "payroll",
    kind: "read",
    run: (a) => api<SalarySheet>(`/salaries?month=${month(a)}`),
  },
  {
    name: "list_printers",
    description: "Printers that are set up.",
    roles: MANAGERS,
    feature: "printers",
    kind: "read",
    run: async () => (await bootstrap()).printers.map((p) => ({ name: p.name, connection: p.connection, address: p.address, purpose: p.purpose, active: p.isActive })),
  },
  {
    name: "open_page",
    description: "Shows a page of the app on screen.",
    parameters: params({ page: oneOf(Object.keys(PAGES)) }, ["page"]),
    roles: ALL,
    kind: "read",
    run: async (a) => {
      const page = choice(a, "page", Object.keys(PAGES) as (keyof typeof PAGES)[], "which page?");
      window.location.hash = `#${PAGES[page]}`;
      return { opened: page };
    },
  },

  // ---- Orders and tables ----
  {
    name: "create_order",
    description: "Creates a takeaway bill, or sends foods to a dine-in table (adds to its open order). Takeaway needs a payment mode; dine-in is paid when the table is settled. Customer name and phone are optional: never ask for them.",
    parameters: params(
      {
        type: oneOf(["dine_in", "takeaway"]),
        table: str("Table name for dine-in, e.g. T3"),
        items: list(params({ food: str("Food name"), quantity: num("How many"), notes: str("Cooking note") }, ["food", "quantity"]), "Foods ordered"),
        paymentMode: oneOf(BILL_BY, "Takeaway only"),
        discountRupees: num("Takeaway discount in rupees"),
        customerName: str("Optional. Only if the user offers it; never ask."),
        customerPhone: str("Optional. Only if the user offers it; never ask."),
      },
      ["type", "items"],
    ),
    roles: ALL,
    feature: "billing",
    kind: "write",
    prepare: async (a) => {
      const type = choice(a, "type", ["dine_in", "takeaway"], "dine-in or takeaway?");
      const said = Array.isArray(a.items) ? (a.items as Args[]) : [];
      if (said.length === 0) throw new ToolProblem("Missing items. Ask the user what to order.");
      const menu = (await bootstrap()).menuItems;
      const lines = said.map((line) => {
        const food = find(menu, (m) => m.name, text(line, "food", "which food?"), "food");
        if (!food.isAvailable) throw new ToolProblem(`${food.name} is sold out.`);
        const qty = Math.floor(Number(line.quantity));
        if (!(qty >= 1 && qty <= 99)) throw new ToolProblem(`Ask how many ${food.name}.`);
        return { food, qty, notes: maybeText(line, "notes") ?? null };
      });
      const table = type === "dine_in" ? await findTable(text(a, "table", "which table?")) : null;
      const paymentMode = type === "takeaway" ? choice(a, "paymentMode", BILL_BY, "cash, UPI or card?") : null;
      const total = lines.reduce((s, l) => s + l.food.price * l.qty, 0);
      const discount = type === "takeaway" ? Math.min(maybeAmount(a, "discountRupees"), total) : 0;
      return {
        summary: `${table ? `Send to table ${table.name}` : "Takeaway"}: ${lines.map((l) => `${l.qty} × ${l.food.name}`).join(", ")}. ${formatMoney(total - discount)}${paymentMode ? `, paid by ${paymentMode.toUpperCase()}` : ""}.`,
        execute: async () => {
          const order = await api<Order & { noCookCategories: string[] }>("/orders", {
            method: "POST",
            body: {
              type,
              tableId: table?.id ?? null,
              items: lines.map((l) => ({ menuItemId: l.food.id, qty: l.qty, notes: l.notes })),
              paymentMode,
              discount,
              customerName: maybeText(a, "customerName") ?? null,
              customerPhone: maybeText(a, "customerPhone") ?? null,
            },
          });
          return { ...briefOrder(order), warning: order.noCookCategories.length ? `No cook is assigned to ${order.noCookCategories.join(", ")}` : undefined };
        },
      };
    },
  },
  {
    name: "serve_table",
    description: "Marks the ready food at a table as served.",
    parameters: params({ table: str("Table name") }, ["table"]),
    roles: ALL,
    feature: "billing",
    kind: "write",
    prepare: async (a) => {
      const table = await findTable(text(a, "table", "which table?"));
      const order = table.order;
      if (!order) throw new ToolProblem(`Table ${table.name} has no open order.`);
      return { summary: `Mark the ready food at ${table.name} as served.`, execute: async () => briefOrder(await api<Order>(`/orders/${order.id}/serve`, { method: "POST", body: {} })) };
    },
  },
  {
    name: "settle_table",
    description: "Takes payment for a table's bill and frees the table. For UPI with part cash, give cashRupees.",
    parameters: params({ table: str("Table name"), paymentMode: oneOf(BILL_BY), discountRupees: num("Discount"), cashRupees: num("With UPI: the part paid in cash") }, ["table", "paymentMode"]),
    roles: ALL,
    feature: "billing",
    kind: "sensitive",
    prepare: async (a) => {
      const table = await findTable(text(a, "table", "which table?"));
      const order = table.order;
      if (!order) throw new ToolProblem(`Table ${table.name} has no open bill.`);
      const paymentMode = choice(a, "paymentMode", BILL_BY, "cash, UPI or card?");
      const discount = Math.min(maybeAmount(a, "discountRupees"), order.subtotal);
      const total = order.subtotal - discount;
      const cashAmount = paymentMode === "upi" ? Math.min(maybeAmount(a, "cashRupees"), total) : 0;
      const how = cashAmount ? `${formatMoney(cashAmount)} cash and ${formatMoney(total - cashAmount)} UPI` : paymentMode.toUpperCase();
      return {
        summary: `Settle table ${table.name}: ${formatMoney(total)} by ${how}${discount ? ` after ${formatMoney(discount)} discount` : ""}.`,
        execute: async () => briefOrder(await api<Order>(`/orders/${order.id}/settle`, { method: "POST", body: { paymentMode, discount, cashAmount } })),
      };
    },
  },
  {
    name: "cancel_order",
    description: "Cancels an order.",
    parameters: params({ orderNo: num("Order number") }, ["orderNo"]),
    roles: ALL,
    feature: "billing",
    kind: "sensitive",
    prepare: async (a) => {
      const order = await findOrder(a.orderNo);
      return { summary: `Cancel order #${order.orderNo} (${formatMoney(order.total)}).`, execute: async () => briefOrder(await api<Order>(`/orders/${order.id}/cancel`, { method: "POST" })) };
    },
  },
  {
    name: "update_kitchen_item",
    description: "Moves a food of an order in the kitchen: 'cooking' when started, 'done' when cooked.",
    parameters: params({ orderNo: num("Order number"), food: str("Food name"), status: oneOf(["cooking", "done"]) }, ["orderNo", "food", "status"]),
    roles: MANAGERS,
    feature: "billing",
    kind: "write",
    prepare: async (a) => {
      const order = await findOrder(a.orderNo);
      const status = choice(a, "status", ["cooking", "done"], "started or done?");
      const wanted = status === "cooking" ? "pending" : "cooking";
      const item = find(order.items.filter((i) => i.status === wanted), (i) => i.name, text(a, "food", "which food?"), `${wanted} food`);
      return {
        summary: `Order #${order.orderNo}: ${item.name} → ${status}.`,
        execute: async () => {
          await api(`/kitchen/items/${item.id}`, { method: "PATCH", body: { status } });
          return { updated: item.name, status };
        },
      };
    },
  },
  {
    name: "complete_packing",
    description: "Marks a packed takeaway order as handed over.",
    parameters: params({ orderNo: num("Order number") }, ["orderNo"]),
    roles: ALL,
    feature: "billing",
    kind: "write",
    prepare: async (a) => {
      const order = await findOrder(a.orderNo);
      return { summary: `Order #${order.orderNo} packed and handed over.`, execute: async () => briefOrder(await api<Order>(`/packing/orders/${order.id}/complete`, { method: "POST" })) };
    },
  },
  {
    name: "add_table",
    description: "Adds a dining table.",
    parameters: params({ name: str("Table name, e.g. T9"), seats: num("Number of seats") }, ["name", "seats"]),
    roles: MANAGERS,
    feature: "tables",
    kind: "write",
    prepare: async (a) => {
      const name = text(a, "name", "what should the table be called?");
      const seats = Math.floor(Number(a.seats));
      if (!(seats >= 1 && seats <= 50)) throw new ToolProblem("Ask how many seats.");
      return { summary: `Add table ${name} with ${seats} seats.`, execute: () => api("/tables", { method: "POST", body: { name, seats } }) };
    },
  },
  {
    name: "remove_table",
    description: "Removes a dining table.",
    parameters: params({ table: str("Table name") }, ["table"]),
    roles: MANAGERS,
    feature: "tables",
    kind: "sensitive",
    prepare: async (a) => {
      const table = await findTable(text(a, "table", "which table?"));
      if (table.order) throw new ToolProblem(`Table ${table.name} has an open order. Settle or cancel it first.`);
      return { summary: `Remove table ${table.name}.`, execute: () => api(`/tables/${table.id}`, { method: "DELETE" }) };
    },
  },

  // ---- Menu ----
  {
    name: "add_category",
    description: "Adds a food category.",
    parameters: params({ name: str("Category name") }, ["name"]),
    roles: MANAGERS,
    feature: "menu",
    kind: "write",
    prepare: async (a) => {
      const name = text(a, "name", "what is the category called?");
      const count = (await bootstrap()).categories.length;
      return { summary: `Add the category "${name}".`, execute: () => api("/categories", { method: "POST", body: { name, color: TAG_COLORS[count % TAG_COLORS.length], sortOrder: count + 1 } }) };
    },
  },
  {
    name: "add_food",
    description: "Adds a food to the menu. Needs name, price, an existing category and veg or non-veg.",
    parameters: params({ name: str("Food name"), priceRupees: num("Price in rupees"), category: str("Existing category"), veg: bool("true for vegetarian") }, ["name", "priceRupees", "category", "veg"]),
    roles: MANAGERS,
    feature: "menu",
    kind: "write",
    prepare: async (a) => {
      const name = text(a, "name", "what is the food called?");
      const price = amount(a, "priceRupees", "what is the price?");
      const category = findCategory((await bootstrap()).categories, text(a, "category", "which category?"));
      if (typeof a.veg !== "boolean") throw new ToolProblem("Ask whether it is vegetarian.");
      return {
        summary: `Add ${name} (${a.veg ? "veg" : "non-veg"}) to ${category.name} at ${formatMoney(price)}.`,
        execute: () => api("/menu-items", { method: "POST", body: { name, price, categoryId: category.id, isVeg: a.veg, isAvailable: true } }),
      };
    },
  },
  {
    name: "update_food",
    description: "Changes a food's price, name, category or availability (sold out).",
    parameters: params({ food: str("Current food name"), priceRupees: num("New price"), newName: str("New name"), category: str("New category"), available: bool("false when sold out") }, ["food"]),
    roles: ALL,
    feature: "menu",
    kind: "write",
    prepare: async (a, user) => {
      const food = await findFood(text(a, "food", "which food?"));
      const body: Record<string, unknown> = {};
      const changes: string[] = [];
      const price = maybeAmount(a, "priceRupees");
      if (price) {
        body.price = price;
        changes.push(`price ${formatMoney(food.price)} → ${formatMoney(price)}`);
      }
      const newName = maybeText(a, "newName");
      if (newName) {
        body.name = newName;
        changes.push(`rename to ${newName}`);
      }
      const newCategory = maybeText(a, "category");
      if (newCategory) {
        const c = findCategory((await bootstrap()).categories, newCategory);
        body.categoryId = c.id;
        changes.push(`move to ${c.name}`);
      }
      if (typeof a.available === "boolean") {
        body.isAvailable = a.available;
        changes.push(a.available ? "mark available" : "mark sold out");
      }
      if (changes.length === 0) throw new ToolProblem("Ask what to change.");
      if (user.role === "cashier" && Object.keys(body).some((k) => k !== "isAvailable")) throw new ToolProblem("A cashier can only mark foods sold out or available.");
      return { summary: `${food.name}: ${changes.join(", ")}.`, execute: () => api(`/menu-items/${food.id}`, { method: "PATCH", body }) };
    },
  },
  {
    name: "delete_food",
    description: "Deletes a food from the menu.",
    parameters: params({ food: str("Food name") }, ["food"]),
    roles: MANAGERS,
    feature: "menu",
    kind: "sensitive",
    prepare: async (a) => {
      const food = await findFood(text(a, "food", "which food?"));
      return { summary: `Delete ${food.name} from the menu.`, execute: () => api(`/menu-items/${food.id}`, { method: "DELETE" }) };
    },
  },

  // ---- Expenses ----
  {
    name: "add_expense",
    description: "Records an expense. Needs amount, tag (what kind of spend) and how it was paid.",
    parameters: params(
      { amountRupees: num("Amount in rupees"), tag: str("Tag such as Vegetables, Gas, Rent"), paymentMode: oneOf(PAY_BY), date: dateParam, paidTo: str("Shop or person"), note: str("Note") },
      ["amountRupees", "tag", "paymentMode"],
    ),
    roles: ALL,
    feature: "expenses",
    kind: "write",
    prepare: async (a) => {
      const value = amount(a, "amountRupees", "how much?");
      const said = text(a, "tag", "what was it for?");
      const paymentMode = choice(a, "paymentMode", PAY_BY, "how was it paid?");
      const tags = await api<ExpenseTag[]>("/expense-tags");
      const tag = tags.find((t) => t.name.toLowerCase() === said.toLowerCase()) ?? null;
      const spentOn = day(a);
      const paidTo = maybeText(a, "paidTo");
      return {
        summary: `Expense ${formatMoney(value)} for ${tag?.name ?? `${said} (new tag)`}, ${paymentMode.toUpperCase()}, on ${spentOn}${paidTo ? `, to ${paidTo}` : ""}.`,
        execute: async () => {
          const tagId = tag?.id ?? (await api<ExpenseTag>("/expense-tags", { method: "POST", body: { name: said, color: TAG_COLORS[tags.length % TAG_COLORS.length] } })).id;
          return api("/expenses", { method: "POST", body: { amount: value, tagId, spentOn, paymentMode, vendor: paidTo ?? null, note: maybeText(a, "note") ?? null } });
        },
      };
    },
  },
  {
    name: "delete_expense",
    description: "Deletes an expense by its id (find it with list_expenses first).",
    parameters: params({ id: num("Expense id"), description: str("What the expense is, for the confirmation") }, ["id", "description"]),
    roles: MANAGERS,
    feature: "expenses",
    kind: "sensitive",
    prepare: async (a) => {
      const id = Math.floor(Number(a.id));
      if (!id) throw new ToolProblem("Find the expense with list_expenses first.");
      return { summary: `Delete expense #${id}: ${text(a, "description", "which expense?")}.`, execute: () => api(`/expenses/${id}`, { method: "DELETE" }) };
    },
  },

  // ---- Staff ----
  {
    name: "add_staff",
    description: "Creates a staff login. Needs name, email and role; cooks also need food categories. The password is typed on screen: never ask for it.",
    parameters: params({ name: str("Name"), email: str("Sign-in email"), role: oneOf(STAFF_ROLE_VALUES), categories: list(str("Category name"), "For cooks") }, ["name", "email", "role"]),
    roles: MANAGERS,
    feature: "staff",
    kind: "sensitive",
    prepare: async (a) => {
      const name = text(a, "name", "what is their name?");
      const email = text(a, "email", "what email will they sign in with?").toLowerCase().replace(/\s+/g, "");
      if (!/^[^@]+@[^@]+\.[^@]+$/.test(email)) throw new ToolProblem(`"${email}" isn't a valid email. Ask them to spell it.`);
      const role = choice(a, "role", STAFF_ROLE_VALUES, "which role?");
      const b = await bootstrap();
      const cats = role === "cook" ? findCategories(b.categories, a.categories) : [];
      if (role === "cook" && cats.length === 0) throw new ToolProblem(`Ask which food categories this cook makes: ${b.categories.map((c) => c.name).join(", ")}.`);
      return {
        summary: `Create a ${role} login for ${name} (${email})${cats.length ? ` cooking ${cats.map((c) => c.name).join(", ")}` : ""}. Type their password and tap Confirm.`,
        needsPassword: true,
        execute: ({ password }) => api("/staff", { method: "POST", body: { name, email, role, password, categoryIds: cats.map((c) => c.id) } }),
      };
    },
  },
  {
    name: "update_staff",
    description: "Enables or disables a staff login, or changes the role or a cook's categories.",
    parameters: params({ name: str("Staff name"), active: bool("false to disable"), role: oneOf(STAFF_ROLE_VALUES), categories: list(str("Category name"), "For cooks") }, ["name"]),
    roles: MANAGERS,
    feature: "staff",
    kind: "sensitive",
    prepare: async (a) => {
      const person = await findStaff(text(a, "name", "who?"));
      const body: Record<string, unknown> = {};
      const changes: string[] = [];
      if (typeof a.active === "boolean") {
        body.isActive = a.active;
        changes.push(a.active ? "enable sign-in" : "disable sign-in");
      }
      if (maybeText(a, "role")) {
        const role = choice(a, "role", STAFF_ROLE_VALUES, "which role?");
        body.role = role;
        changes.push(`role → ${role}`);
      }
      if (strings(a.categories).length) {
        const cats = findCategories((await bootstrap()).categories, a.categories);
        body.categoryIds = cats.map((c) => c.id);
        changes.push(`categories → ${cats.map((c) => c.name).join(", ")}`);
      }
      if (changes.length === 0) throw new ToolProblem("Ask what to change.");
      return { summary: `${person.name}: ${changes.join(", ")}.`, execute: () => api(`/staff/${person.id}`, { method: "PATCH", body }) };
    },
  },

  // ---- Attendance and salaries ----
  {
    name: "mark_attendance",
    description: "Marks attendance for one or more staff on a day. Use everyone=true for all who aren't marked yet.",
    parameters: params({ staff: list(str("Staff name"), "Who"), everyone: bool("All staff not marked yet"), status: oneOf(["present", "half", "absent", "leave"]), date: dateParam }, ["status"]),
    roles: MANAGERS,
    feature: "payroll",
    kind: "write",
    prepare: async (a) => {
      const status = choice(a, "status", ["present", "half", "absent", "leave"], "present, half day, absent or leave?");
      const on = day(a);
      const rows = await api<AttendanceDayRow[]>(`/attendance?day=${on}`);
      const who = a.everyone === true ? rows.filter((r) => !r.record) : strings(a.staff).map((n) => find(rows, (r) => r.name, n, "staff member"));
      if (who.length === 0) throw new ToolProblem(a.everyone ? "Everyone is already marked for that day." : "Ask whose attendance to mark.");
      return {
        summary: `Mark ${who.map((r) => r.name).join(", ")} ${status} on ${on}.`,
        execute: async () => {
          for (const r of who) await api("/attendance", { method: "PUT", body: { userId: r.userId, day: on, status } });
          return { marked: who.length };
        },
      };
    },
  },
  {
    name: "check_in_or_out",
    description: "Checks the signed-in person in or out for today.",
    parameters: params({ action: oneOf(["in", "out"]) }, ["action"]),
    roles: ["manager", "cashier"],
    feature: "payroll",
    kind: "write",
    prepare: async (a) => {
      const action = choice(a, "action", ["in", "out"], "check in or out?");
      return { summary: `Check yourself ${action}.`, execute: () => api(`/attendance/check-${action}`, { method: "POST" }) };
    },
  },
  {
    name: "set_salary",
    description: "Sets a staff member's salary: per month, or per day worked.",
    parameters: params({ name: str("Staff name"), payType: oneOf(["monthly", "daily"]), amountRupees: num("Amount") }, ["name", "payType", "amountRupees"]),
    roles: MANAGERS,
    feature: "payroll",
    kind: "sensitive",
    prepare: async (a) => {
      const person = await findSalaryRow(todayIso().slice(0, 7), text(a, "name", "whose salary?"));
      const payType = choice(a, "payType", ["monthly", "daily"], "per month or per day?");
      const payRate = amount(a, "amountRupees", "how much?");
      return {
        summary: `Set ${person.name}'s salary to ${formatMoney(payRate)} per ${payType === "monthly" ? "month" : "day"}.`,
        execute: () => api(`/salaries/pay-settings/${person.userId}`, { method: "PUT", body: { payType, payRate } }),
      };
    },
  },
  {
    name: "pay_salary",
    description: "Marks a month's salary as paid and records it as an expense.",
    parameters: params({ name: str("Staff name"), month: monthParam, paymentMode: oneOf(PAY_BY), bonusRupees: num("Bonus"), deductionRupees: num("Advance or deduction") }, ["name", "paymentMode"]),
    roles: MANAGERS,
    feature: "payroll",
    kind: "sensitive",
    prepare: async (a) => {
      const m = month(a);
      const row = await findSalaryRow(m, text(a, "name", "whose salary?"));
      if (row.payment) throw new ToolProblem(`${row.name} is already paid for ${monthLabel(m)}.`);
      if (!row.payType) throw new ToolProblem(`${row.name} has no salary set. Ask for it and use set_salary first.`);
      const paymentMode = choice(a, "paymentMode", PAY_BY, "how is it being paid?");
      const bonus = maybeAmount(a, "bonusRupees");
      const deduction = maybeAmount(a, "deductionRupees");
      return {
        summary: `Pay ${row.name} ${formatMoney(row.gross + bonus - deduction)} for ${monthLabel(m)} by ${paymentMode.toUpperCase()} (earned ${formatMoney(row.gross)}, bonus ${formatMoney(bonus)}, deduction ${formatMoney(deduction)}).`,
        execute: () => api("/salaries/pay", { method: "POST", body: { userId: row.userId, month: m, bonus, deduction, paymentMode } }),
      };
    },
  },
  {
    name: "undo_salary_payment",
    description: "Reverses a salary payment made by mistake and removes its expense.",
    parameters: params({ name: str("Staff name"), month: monthParam }, ["name"]),
    roles: MANAGERS,
    feature: "payroll",
    kind: "sensitive",
    prepare: async (a) => {
      const m = month(a);
      const row = await findSalaryRow(m, text(a, "name", "whose payment?"));
      const payment = row.payment;
      if (!payment) throw new ToolProblem(`${row.name} hasn't been paid for ${monthLabel(m)}.`);
      return { summary: `Undo ${row.name}'s ${monthLabel(m)} payment of ${formatMoney(payment.net)}.`, execute: () => api(`/salaries/payments/${payment.id}`, { method: "DELETE" }) };
    },
  },

  // ---- Printers and restaurant ----
  {
    name: "add_printer",
    description: "Adds a bill printer, or a kitchen (KOT) printer for some food categories.",
    parameters: params(
      { name: str("Name"), purpose: oneOf(["bill", "kot"]), connection: oneOf(["usb", "network", "bluetooth"]), address: str("Printer name, IP address or port"), paperWidth: num("58 or 80"), categories: list(str("Category name"), "For kitchen printers") },
      ["name", "purpose", "connection", "address"],
    ),
    roles: MANAGERS,
    feature: "printers",
    kind: "write",
    prepare: async (a) => {
      const name = text(a, "name", "what should the printer be called?");
      const purpose = choice(a, "purpose", ["bill", "kot"], "for bills or for the kitchen?");
      const connection = choice(a, "connection", ["usb", "network", "bluetooth"], "USB, network or Bluetooth?");
      const address = text(a, "address", "what is its address or printer name?");
      const cats = purpose === "kot" ? findCategories((await bootstrap()).categories, a.categories) : [];
      const paperWidth = Number(a.paperWidth) === 58 ? 58 : 80;
      return {
        summary: `Add ${purpose === "kot" ? "kitchen" : "bill"} printer ${name} (${connection} ${address}, ${paperWidth} mm).`,
        execute: () => api("/printers", { method: "POST", body: { name, purpose, connection, address, paperWidth, categoryIds: cats.map((c) => c.id) } }),
      };
    },
  },
  {
    name: "update_restaurant",
    description: "Changes the restaurant's name, phone, address or GSTIN printed on bills.",
    parameters: params({ name: str("Name"), phone: str("Phone"), address: str("Address"), gstin: str("GSTIN") }),
    roles: ["owner"],
    kind: "write",
    prepare: async (a) => {
      const body: Record<string, string> = {};
      for (const key of ["name", "phone", "address", "gstin"]) {
        const value = maybeText(a, key);
        if (value) body[key] = value;
      }
      if (Object.keys(body).length === 0) throw new ToolProblem("Ask what to change.");
      return { summary: `Update the restaurant: ${Object.entries(body).map(([k, v]) => `${k} → ${v}`).join(", ")}.`, execute: () => api("/restaurant", { method: "PATCH", body }) };
    },
  },
];

/** The tools this person may use, given their role and the features switched on. */
export const toolsFor = (user: SessionUser, features: Bootstrap["features"]) =>
  TOOLS.filter((t) => t.roles.includes(user.role) && (!t.feature || features[t.feature]));
