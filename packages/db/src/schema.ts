import {
  bigint,
  boolean,
  date,
  doublePrecision,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["super_admin", "owner", "manager", "cashier", "cook", "packer", "waiter"]);
export const subscriptionStatusEnum = pgEnum("subscription_status", ["active", "expired", "cancelled"]);
export const orderTypeEnum = pgEnum("order_type", ["dine_in", "takeaway", "delivery"]);
/**
 * placed/cooking: in the kitchen · packing: takeaway ready to pack ·
 * serving: dine-in food ready for the waiter · served: everything at the table, awaiting the bill.
 */
export const orderStatusEnum = pgEnum("order_status", ["placed", "cooking", "packing", "serving", "served", "completed", "cancelled"]);
export const itemStatusEnum = pgEnum("item_status", ["pending", "cooking", "done", "served"]);
export const printerConnectionEnum = pgEnum("printer_connection", ["usb", "network", "bluetooth"]);
export const printerPurposeEnum = pgEnum("printer_purpose", ["kot", "bill"]);
export const payTypeEnum = pgEnum("pay_type", ["monthly", "daily"]);
export const attendanceStatusEnum = pgEnum("attendance_status", ["present", "half", "absent", "leave"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

// ---- Platform: plans, restaurants, subscriptions ----

export const plans = pgTable("plans", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  /** Price per billing period, in paise. */
  price: integer("price").notNull(),
  durationDays: integer("duration_days").notNull(),
  maxStaff: integer("max_staff").notNull().default(10),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const restaurants = pgTable("restaurants", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone"),
  address: text("address"),
  gstin: text("gstin"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    planId: integer("plan_id")
      .notNull()
      .references(() => plans.id),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: subscriptionStatusEnum("status").notNull().default("active"),
    amount: integer("amount").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("subscriptions_restaurant_idx").on(t.restaurantId)],
);

// ---- Restaurant setup: menu categories, printers, staff ----

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  /** Optional for staff, who sign in with a username. */
  email: text("email").unique(),
  /** Lower case, unique across all restaurants. */
  username: text("username").unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: roleEnum("role").notNull(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }),
  /** For cooks: the food categories they cook. Orders show them only these foods. */
  categoryIds: integer("category_ids").array().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  /** How salary is worked out; null until the owner sets it. */
  payType: payTypeEnum("pay_type"),
  /** In paise: per month for "monthly", per day for "daily". */
  payRate: integer("pay_rate").notNull().default(0),
  createdAt: createdAt(),
});

/**
 * More shops an owner runs. Their own login belongs to one restaurant (users.restaurant_id); each row here lets
 * them switch to another one with the same login. Added by the platform owner.
 */
export const ownerRestaurants = pgTable(
  "owner_restaurants",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("owner_restaurants_user_restaurant_idx").on(t.userId, t.restaurantId)],
);

/** Food category. Doubles as the kitchen routing tag: cooks see only their categories' foods. */
export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull().default("#2a78d6"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

export const menuItems = pgTable(
  "menu_items",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    /** In paise. */
    price: integer("price").notNull(),
    isVeg: boolean("is_veg").notNull().default(true),
    isAvailable: boolean("is_available").notNull().default(true),
    /** The dish's number in this restaurant (1, 2, 3…), given when it's added. Typed on the Billing page to find it. */
    code: integer("code"),
    createdAt: createdAt(),
  },
  (t) => [index("menu_items_restaurant_idx").on(t.restaurantId), uniqueIndex("menu_items_restaurant_code_idx").on(t.restaurantId, t.code)],
);

export const printers = pgTable("printers", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  connection: printerConnectionEnum("connection").notNull(),
  /** usb: OS printer name · network: ip[:port] · bluetooth: serial port path or OS printer name */
  address: text("address").notNull(),
  /** Paper width in millimetres: 58 and 80 are the usual rolls, but any size can be set. */
  paperWidth: integer("paper_width").notNull().default(80),
  /** Bill length in millimetres. Null means as long as the bill needs (a roll). */
  paperHeight: integer("paper_height"),
  purpose: printerPurposeEnum("purpose").notNull(),
  /** For KOT printers: the food categories whose items it prints. */
  categoryIds: integer("category_ids").array().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

/** Dining tables, added by the owner or manager. Waiters take orders against them. */
export const diningTables = pgTable(
  "dining_tables",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    seats: integer("seats").notNull().default(4),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("dining_tables_restaurant_name_idx").on(t.restaurantId, t.name)],
);

// ---- Orders ----

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderNo: integer("order_no").notNull(),
    type: orderTypeEnum("type").notNull(),
    status: orderStatusEnum("status").notNull().default("placed"),
    tableId: integer("table_id").references(() => diningTables.id, { onDelete: "set null" }),
    /** Table name at the time of the order, for bills and history. */
    tableNo: text("table_no"),
    /** Tells a table's bills apart: "A", "B" or a name. Null while the table has only one bill. */
    billLabel: text("bill_label"),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    customerAddress: text("customer_address"),
    notes: text("notes"),
    subtotal: integer("subtotal").notNull(),
    /** No longer charged; kept for bills made before tax was removed. */
    tax: integer("tax").notNull().default(0),
    discount: integer("discount").notNull().default(0),
    total: integer("total").notNull(),
    /** cash · upi · card · split (part cash, part UPI) */
    paymentMode: text("payment_mode"),
    paidCash: integer("paid_cash").notNull().default(0),
    paidUpi: integer("paid_upi").notNull().default(0),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    /** Set by a bill made offline in the desktop app. Sending it again (a lost reply) finds this order instead of making another. */
    clientRef: text("client_ref"),
    createdAt: createdAt(),
    cookedAt: timestamp("cooked_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("orders_restaurant_no_idx").on(t.restaurantId, t.orderNo),
    uniqueIndex("orders_client_ref_idx").on(t.restaurantId, t.clientRef),
    index("orders_restaurant_status_idx").on(t.restaurantId, t.status),
    index("orders_table_idx").on(t.tableId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    menuItemId: integer("menu_item_id").references(() => menuItems.id, { onDelete: "set null" }),
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    price: integer("price").notNull(),
    qty: integer("qty").notNull(),
    notes: text("notes"),
    status: itemStatusEnum("status").notNull().default("pending"),
    /** 1 for the first send to the kitchen; later additions to a table's order get 2, 3, … */
    round: integer("round").notNull().default(1),
    addedBy: integer("added_by").references(() => users.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    servedAt: timestamp("served_at", { withTimezone: true }),
    cookedBy: integer("cooked_by").references(() => users.id, { onDelete: "set null" }),
    /** When it was ordered: a later round waits from then, not from when the bill was opened. */
    createdAt: createdAt(),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    index("order_items_category_status_idx").on(t.categoryId, t.status),
  ],
);

// ---- Expenses ----

/** Restaurant-defined expense tag, e.g. "Vegetables", "Gas", "Salary". */
export const expenseTags = pgTable(
  "expense_tags",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("#6B7178"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("expense_tags_restaurant_name_idx").on(t.restaurantId, t.name)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    tagId: integer("tag_id").references(() => expenseTags.id, { onDelete: "set null" }),
    /** In paise. */
    amount: integer("amount").notNull(),
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    vendor: text("vendor"),
    note: text("note"),
    paymentMode: text("payment_mode"),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("expenses_restaurant_date_idx").on(t.restaurantId, t.spentOn)],
);

// ---- Payroll: attendance and salaries ----

/** One row per staff member per day. */
export const attendance = pgTable(
  "attendance",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    status: attendanceStatusEnum("status").notNull().default("present"),
    checkInAt: timestamp("check_in_at", { withTimezone: true }),
    checkOutAt: timestamp("check_out_at", { withTimezone: true }),
    note: text("note"),
    markedBy: integer("marked_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("attendance_user_day_idx").on(t.userId, t.day), index("attendance_restaurant_day_idx").on(t.restaurantId, t.day)],
);

/** A salary that has been paid, with the attendance it was calculated from. Its amount is also an expense. */
export const salaryPayments = pgTable(
  "salary_payments",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "YYYY-MM": the month the salary is for. */
    month: text("month").notNull(),
    payType: payTypeEnum("pay_type").notNull(),
    payRate: integer("pay_rate").notNull(),
    presentDays: integer("present_days").notNull().default(0),
    halfDays: integer("half_days").notNull().default(0),
    absentDays: integer("absent_days").notNull().default(0),
    leaveDays: integer("leave_days").notNull().default(0),
    /** All in paise. */
    gross: integer("gross").notNull(),
    bonus: integer("bonus").notNull().default(0),
    deduction: integer("deduction").notNull().default(0),
    net: integer("net").notNull(),
    note: text("note"),
    paymentMode: text("payment_mode").notNull(),
    expenseId: integer("expense_id").references(() => expenses.id, { onDelete: "set null" }),
    paidBy: integer("paid_by").references(() => users.id, { onDelete: "set null" }),
    paidAt: createdAt(),
  },
  (t) => [uniqueIndex("salary_payments_user_month_idx").on(t.userId, t.month), index("salary_payments_restaurant_month_idx").on(t.restaurantId, t.month)],
);

// ---- Platform controls: features per restaurant ----

/** Platform owner's switch for one feature of one restaurant. No row means on. */
export const restaurantFeatures = pgTable(
  "restaurant_features",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    feature: text("feature").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    lastResetAt: timestamp("last_reset_at", { withTimezone: true }),
    lastResetRows: integer("last_reset_rows"),
  },
  (t) => [uniqueIndex("restaurant_features_idx").on(t.restaurantId, t.feature)],
);

/** What the voice assistant did, one row per action. */
export const assistantLogs = pgTable(
  "assistant_logs",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    summary: text("summary"),
    ok: boolean("ok").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("assistant_logs_restaurant_idx").on(t.restaurantId, t.createdAt)],
);

// ---- Voice usage and what it costs ----

/** The platform owner's prices for voice. One row. Google's prices are US dollars per million tokens. */
export const voicePricing = pgTable("voice_pricing", {
  id: integer("id").primaryKey(),
  /** Added on top of Google's cost, in percent. */
  marginPercent: doublePrecision("margin_percent").notNull(),
  usdInr: doublePrecision("usd_inr").notNull(),
  textInUsd: doublePrecision("text_in_usd").notNull(),
  audioInUsd: doublePrecision("audio_in_usd").notNull(),
  imageInUsd: doublePrecision("image_in_usd").notNull().default(1),
  textOutUsd: doublePrecision("text_out_usd").notNull(),
  audioOutUsd: doublePrecision("audio_out_usd").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * One voice conversation, metered by the API as it passes the audio to Gemini. The cost, margin and
 * exchange rate are the ones in force when it happened, so later price changes don't rewrite bills.
 */
export const voiceSessions = pgTable(
  "voice_sessions",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    model: text("model").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    seconds: integer("seconds").notNull().default(0),
    turns: integer("turns").notNull().default(0),
    textInTokens: integer("text_in_tokens").notNull().default(0),
    audioInTokens: integer("audio_in_tokens").notNull().default(0),
    /** Photos shown to the assistant. */
    imageInTokens: integer("image_in_tokens").notNull().default(0),
    textOutTokens: integer("text_out_tokens").notNull().default(0),
    audioOutTokens: integer("audio_out_tokens").notNull().default(0),
    thoughtTokens: integer("thought_tokens").notNull().default(0),
    /** Google's cost in millionths of a US dollar. */
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    usdInr: doublePrecision("usd_inr").notNull(),
    marginPercent: doublePrecision("margin_percent").notNull(),
  },
  (t) => [index("voice_sessions_restaurant_idx").on(t.restaurantId, t.startedAt)],
);

// ---- Push notifications ----

/** The server's signing keys for push messages. One row. */
export const pushKeys = pgTable("push_keys", {
  id: integer("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
});

/** A staff member's phone or tablet that asked to be notified. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: integer("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: createdAt(),
});
