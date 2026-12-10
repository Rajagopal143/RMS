import { Router } from "express";
import { and, asc, desc, eq, gte, inArray, lt, max, ne, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { categories, db, diningTables, expenses, menuItems, orderItems, orders, restaurants, users } from "@workspace/db";
import { MAX_BILL_LABEL, tableMark } from "@workspace/shared/bills";
import { ownerShopIds, requireRole, restaurantId } from "../lib/auth.js";
import { publish, type RealtimeEvent } from "../lib/events.js";
import { HttpError, idParam, notFound, parse } from "../lib/http.js";
import { notifyStaff } from "../lib/push.js";

/** Billing, table service, kitchen and packing. */
export const ordersRouter = Router();

type OrderRow = typeof orders.$inferSelect;
type ItemRow = typeof orderItems.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const CLOSED = ["completed", "cancelled"] as const;

async function withItems(rows: OrderRow[]) {
  if (rows.length === 0) return [];
  const items = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, rows.map((o) => o.id)))
    .orderBy(asc(orderItems.id));
  return rows.map((o) => ({ ...o, items: items.filter((i) => i.orderId === o.id) }));
}

async function loadOrder(rid: number, id: number) {
  const [order] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.restaurantId, rid)));
  if (!order) throw notFound("Order");
  return (await withItems([order]))[0]!;
}

const categoriesOf = (items: { categoryId: number | null }[]) => [
  ...new Set(items.map((i) => i.categoryId).filter((c): c is number => c !== null)),
];

function orderEvent(type: RealtimeEvent["type"], order: OrderRow, extra: Partial<RealtimeEvent> = {}): RealtimeEvent {
  return {
    type,
    restaurantId: order.restaurantId,
    orderId: order.id,
    orderNo: order.orderNo,
    orderType: order.type,
    status: order.status,
    tableName: order.tableNo,
    billLabel: order.billLabel,
    ...extra,
  };
}

/**
 * Derives the order status from its items; returns the updated order if it changed.
 * Kitchen first (placed → cooking); then takeaway goes to packing, and dine-in
 * goes to the waiter (serving) until every item is at the table (served).
 */
async function syncOrderStatus(orderId: number): Promise<OrderRow | null> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order || order.status === "completed" || order.status === "cancelled") return null;
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const inKitchen = items.some((i) => i.status === "pending" || i.status === "cooking");
  let next: OrderRow["status"];
  if (inKitchen) next = items.some((i) => i.status !== "pending") ? "cooking" : "placed";
  else if (order.type !== "dine_in") next = "packing";
  else next = items.some((i) => i.status === "done") ? "serving" : "served";
  if (next === order.status) return null;
  const [updated] = await db
    .update(orders)
    .set({ status: next, cookedAt: inKitchen ? null : (order.cookedAt ?? new Date()) })
    .where(eq(orders.id, orderId))
    .returning();
  return updated ?? null;
}

/** Names of the given categories that no active cook is assigned to: their foods won't show on any kitchen screen. */
async function categoriesWithoutCook(rid: number, categoryIds: number[]): Promise<string[]> {
  if (categoryIds.length === 0) return [];
  const cooks = await db
    .select({ categoryIds: users.categoryIds })
    .from(users)
    .where(and(eq(users.restaurantId, rid), eq(users.role, "cook"), eq(users.isActive, true)));
  const covered = new Set(cooks.flatMap((c) => c.categoryIds));
  const missing = categoryIds.filter((id) => !covered.has(id));
  if (missing.length === 0) return [];
  const rows = await db.select({ name: categories.name }).from(categories).where(inArray(categories.id, missing));
  return rows.map((r) => r.name);
}

// ---- Taking orders: cashier billing and waiter table service ----

const lineInput = z.object({
  menuItemId: z.number().int(),
  qty: z.number().int().min(1).max(99),
  notes: z.string().trim().nullish(),
});

const orderInput = z.object({
  type: z.enum(["dine_in", "takeaway"]),
  tableId: z.number().int().nullish(),
  customerName: z.string().trim().nullish(),
  customerPhone: z.string().trim().nullish(),
  notes: z.string().trim().nullish(),
  discount: z.number().int().min(0).default(0),
  paymentMode: z.enum(["cash", "upi", "card"]).nullish(),
  items: z.array(lineInput).min(1, "Add at least one item"),
  /** Dine-in: add to this open bill of the table. */
  orderId: z.number().int().nullish(),
  /** Dine-in: open another bill on the table instead. */
  newBill: z.boolean().optional(),
  billLabel: z.string().trim().max(MAX_BILL_LABEL).nullish(),
  /** Bill only: nothing goes to the kitchen, the foods count as served. A restaurant with no cook or packer logins always works this way. */
  direct: z.boolean().optional(),
  /** From the desktop app's offline queue: the same bill sent twice is made once. */
  clientRef: z.string().trim().min(8).max(64).optional(),
  /** When an offline bill was really made. */
  madeAt: z.iso.datetime().optional(),
});

// ---- Bills on a table ----

const openBills = (tx: Tx, tableId: number) =>
  tx
    .select()
    .from(orders)
    .where(and(eq(orders.tableId, tableId), notInArray(orders.status, [...CLOSED])))
    .orderBy(asc(orders.createdAt), asc(orders.id));

/** A label for another bill: the one asked for, or the letter after the latest one on the table. */
function freeLabel(bills: OrderRow[], wanted?: string | null): string {
  const taken = new Set(bills.map((b) => b.billLabel?.toLowerCase()));
  if (wanted) {
    if (taken.has(wanted.toLowerCase())) throw new HttpError(409, `This table already has a bill called ${wanted}`);
    return wanted;
  }
  // Carry on past the highest letter in use, so a paid bill's letter doesn't jump the queue.
  const highest = Math.max(64, ...bills.map((b) => (/^[A-Z]$/.test(b.billLabel ?? "") ? b.billLabel!.charCodeAt(0) : 64)));
  for (let step = 1; step <= 26; step++) {
    const letter = String.fromCharCode(65 + ((highest - 65 + step) % 26));
    if (!taken.has(letter.toLowerCase())) return letter;
  }
  return String(bills.length + 1);
}

/** A table's only bill needs no label; once there is a second, every bill on it gets one. */
async function labelUnlabelled(tx: Tx, bills: OrderRow[]) {
  for (const bill of bills) {
    if (bill.billLabel) continue;
    bill.billLabel = freeLabel(bills);
    await tx.update(orders).set({ billLabel: bill.billLabel }).where(eq(orders.id, bill.id));
  }
}

const nextOrderNo = async (tx: Tx, rid: number) => {
  const [row] = await tx
    .select({ next: sql<number>`coalesce(max(${orders.orderNo}), 0)::int + 1` })
    .from(orders)
    .where(eq(orders.restaurantId, rid));
  return row?.next ?? 1;
};

/** Resolves ordered lines against the menu and prices them. No tax is charged. */
async function priceLines(rid: number, input: z.infer<typeof lineInput>[]) {
  const ids = [...new Set(input.map((i) => i.menuItemId))];
  const menu = await db
    .select()
    .from(menuItems)
    .where(and(eq(menuItems.restaurantId, rid), inArray(menuItems.id, ids)));
  const lines = input.map((line) => {
    const item = menu.find((m) => m.id === line.menuItemId);
    if (!item) throw new HttpError(400, "An item on this order is no longer on the menu");
    if (!item.isAvailable) throw new HttpError(400, `${item.name} is sold out`);
    return { line, item };
  });
  const subtotal = lines.reduce((s, { line, item }) => s + item.price * line.qty, 0);
  return { lines, subtotal };
}

async function insertItems(tx: Tx, order: OrderRow, lines: Awaited<ReturnType<typeof priceLines>>["lines"], round: number, userId: number, direct = false) {
  return tx
    .insert(orderItems)
    .values(
      lines.map(({ line, item }) => ({
        orderId: order.id,
        restaurantId: order.restaurantId,
        menuItemId: item.id,
        // Foods without a category have no cook to go to (e.g. bottled water): they skip the kitchen.
        categoryId: item.categoryId,
        name: item.name,
        price: item.price,
        qty: line.qty,
        notes: line.notes,
        round,
        addedBy: userId,
        status: direct ? ("served" as const) : item.categoryId === null ? ("done" as const) : ("pending" as const),
        doneAt: direct || item.categoryId === null ? new Date() : null,
      })),
    )
    .returning();
}

/** True when someone is signed up to cook or pack. Without them a bill is only a bill: nothing waits on a kitchen. */
async function hasKitchenStaff(rid: number) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.restaurantId, rid), eq(users.isActive, true), inArray(users.role, ["cook", "packer"])));
  return (row?.n ?? 0) > 0;
}

/**
 * Creates an order. For a table, the items join one of its open bills as a new round (the only one,
 * or the one named by orderId), or open another bill with newBill. Items go straight to the cooks of
 * their categories. Dine-in is paid later, bill by bill.
 */
ordersRouter.post("/orders", requireRole("owner", "manager", "cashier", "waiter"), async (req, res) => {
  const rid = restaurantId(req);
  const user = req.user!;
  const body = parse(orderInput, req.body);
  if (user.role === "waiter" && body.type !== "dine_in") throw new HttpError(403, "Waiters take table orders only");

  let table: typeof diningTables.$inferSelect | undefined;
  if (body.type === "dine_in") {
    if (!body.tableId) throw new HttpError(400, "Pick a table");
    [table] = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.id, body.tableId), eq(diningTables.restaurantId, rid), eq(diningTables.isActive, true)));
    if (!table) throw new HttpError(400, "That table doesn't exist");
  }

  const priced = await priceLines(rid, body.items);
  if (body.direct && body.type !== "takeaway") throw new HttpError(400, "A bill-only sale is for takeaway");
  // Nobody to cook or pack (or the desktop app sent it from its offline queue): just the bill, counted in sales at once.
  const direct = !!body.direct || !(await hasKitchenStaff(rid));
  const madeAt = body.madeAt ? new Date(Math.min(new Date(body.madeAt).getTime(), Date.now())) : null;

  const result = await db.transaction(async (tx) => {
    // Serialise order numbering and table opening per restaurant.
    await tx.execute(sql`select pg_advisory_xact_lock(${rid})`);

    if (body.clientRef) {
      const [again] = await tx.select().from(orders).where(and(eq(orders.restaurantId, rid), eq(orders.clientRef, body.clientRef)));
      if (again) return { order: again, added: [] as ItemRow[], isNew: false, duplicate: true };
    }

    let label: string | null = null;
    if (table) {
      const bills = await openBills(tx, table.id);
      let open: OrderRow | undefined;
      if (body.orderId) {
        open = bills.find((b) => b.id === body.orderId);
        if (!open) throw new HttpError(409, "That bill is already closed or belongs to another table");
      } else if (!body.newBill && bills.length > 1) {
        throw new HttpError(409, `Table ${table.name} has ${bills.length} bills. Pick one, or start a new bill.`);
      } else if (!body.newBill) {
        open = bills[0];
      }
      if (!open && bills.length > 0) {
        await labelUnlabelled(tx, bills);
        label = freeLabel(bills, body.billLabel);
      } else if (!open) {
        label = body.billLabel || null;
      }
      if (open) {
        const [{ lastRound } = { lastRound: 1 }] = await tx
          .select({ lastRound: max(orderItems.round) })
          .from(orderItems)
          .where(eq(orderItems.orderId, open.id));
        const added = await insertItems(tx, open, priced.lines, (lastRound ?? 1) + 1, user.id, direct);
        const [updated] = await tx
          .update(orders)
          .set({
            subtotal: open.subtotal + priced.subtotal,
            total: open.subtotal + priced.subtotal - open.discount,
            notes: body.notes ?? open.notes,
          })
          .where(eq(orders.id, open.id))
          .returning();
        return { order: updated!, added, isNew: false, duplicate: false };
      }
    }

    const next = await nextOrderNo(tx, rid);
    const discount = table ? 0 : Math.min(body.discount, priced.subtotal);
    const [order] = await tx
      .insert(orders)
      .values({
        restaurantId: rid,
        orderNo: next,
        type: body.type,
        tableId: table?.id ?? null,
        tableNo: table?.name ?? null,
        billLabel: label,
        customerName: body.customerName,
        customerPhone: body.customerPhone,
        notes: body.notes,
        subtotal: priced.subtotal,
        discount,
        total: priced.subtotal - discount,
        // Dine-in pays when the table settles; takeaway pays now.
        paymentMode: table ? null : body.paymentMode,
        paidCash: !table && body.paymentMode === "cash" ? priced.subtotal - discount : 0,
        paidUpi: !table && body.paymentMode === "upi" ? priced.subtotal - discount : 0,
        createdBy: user.id,
        clientRef: body.clientRef ?? null,
        ...(madeAt ? { createdAt: madeAt } : {}),
        // A takeaway with no kitchen is finished as soon as it's paid.
        ...(direct && !table ? { status: "completed" as const, cookedAt: madeAt ?? new Date(), completedAt: madeAt ?? new Date() } : {}),
      })
      .returning();
    const added = await insertItems(tx, order!, priced.lines, 1, user.id, direct);
    return { order: order!, added, isNew: true, duplicate: false };
  });

  const full = await (async () => {
    if (!result.duplicate) await syncOrderStatus(result.order.id);
    return loadOrder(rid, result.order.id);
  })();
  if (result.duplicate) {
    res.status(200).json({ ...full, addedItemIds: [], noCookCategories: [] });
    return;
  }
  await publish(
    orderEvent(result.isNew ? "order.created" : "items.added", full, {
      itemIds: result.added.map((i) => i.id),
      categoryIds: categoriesOf(result.added),
      source: user.role,
    }),
  );
  const forCooks = direct ? [] : result.added.filter((i) => i.categoryId !== null);
  if (forCooks.length) {
    void notifyStaff(
      rid,
      { roles: ["cook"], categoryIds: categoriesOf(forCooks) },
      // Cooks work by food, not by table. The number keeps one order's notice from replacing another's.
      { title: `New food to cook · #${full.orderNo}`, body: forCooks.map((i) => `${i.qty} × ${i.name}`).join(", ") },
    );
  }
  res.status(201).json({
    ...full,
    addedItemIds: result.added.map((i) => i.id),
    noCookCategories: direct ? [] : await categoriesWithoutCook(rid, categoriesOf(result.added)),
  });
});

const boardStatuses = ["placed", "cooking", "packing", "serving", "served", "completed", "cancelled"] as const;

ordersRouter.get("/orders", requireRole("owner", "manager", "cashier"), async (req, res) => {
  const rid = restaurantId(req);
  const q = parse(
    z.object({
      status: z.enum([...boardStatuses, "active"]).optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
    req.query,
  );
  const conds = [eq(orders.restaurantId, rid)];
  if (q.status === "active") conds.push(notInArray(orders.status, [...CLOSED]));
  else if (q.status) conds.push(eq(orders.status, q.status));
  if (q.date) {
    const from = new Date(`${q.date}T00:00:00`);
    conds.push(gte(orders.createdAt, from), lt(orders.createdAt, new Date(from.getTime() + 86_400_000)));
  }
  const rows = await db
    .select()
    .from(orders)
    .where(and(...conds))
    .orderBy(desc(orders.createdAt))
    .limit(200);
  res.json(await withItems(rows));
});

ordersRouter.get("/orders/:id", async (req, res) => {
  res.json(await loadOrder(restaurantId(req), idParam(req.params.id)));
});

ordersRouter.post("/orders/:id/cancel", requireRole("owner", "manager", "cashier"), async (req, res) => {
  const rid = restaurantId(req);
  const order = await loadOrder(rid, idParam(req.params.id));
  if (order.status === "completed") throw new HttpError(409, "A completed order can't be cancelled");
  const [updated] = await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, order.id)).returning();
  await publish(orderEvent("order.updated", updated!, { categoryIds: categoriesOf(order.items) }));
  res.json(await loadOrder(rid, order.id));
});

// ---- Tables: what's at every table right now ----

ordersRouter.get("/tables/status", requireRole("owner", "manager", "cashier", "waiter"), async (req, res) => {
  const rid = restaurantId(req);
  const tables = await db
    .select()
    .from(diningTables)
    .where(and(eq(diningTables.restaurantId, rid), eq(diningTables.isActive, true)))
    .orderBy(asc(diningTables.sortOrder), asc(diningTables.id));
  const open = await withItems(
    await db
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, rid), eq(orders.type, "dine_in"), notInArray(orders.status, [...CLOSED])))
      .orderBy(asc(orders.createdAt)),
  );
  res.json(tables.map((t) => ({ ...t, orders: open.filter((o) => o.tableId === t.id) })));
});

const BILL_STAFF = requireRole("owner", "manager", "cashier", "waiter");

async function openTableBill(rid: number, id: number) {
  const order = await loadOrder(rid, id);
  if (order.type !== "dine_in" || !order.tableId) throw new HttpError(400, "Only table bills can be changed this way");
  if (CLOSED.includes(order.status as (typeof CLOSED)[number])) throw new HttpError(409, "This bill is already closed");
  return order;
}

/** Names a bill, e.g. after whoever is paying it. */
ordersRouter.patch("/orders/:id/bill", BILL_STAFF, async (req, res) => {
  const rid = restaurantId(req);
  const { label } = parse(z.object({ label: z.string().trim().min(1, "Enter a name").max(MAX_BILL_LABEL) }), req.body);
  const order = await openTableBill(rid, idParam(req.params.id));
  const updated = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${rid})`);
    const others = (await openBills(tx, order.tableId!)).filter((b) => b.id !== order.id);
    const [row] = await tx.update(orders).set({ billLabel: freeLabel(others, label) }).where(eq(orders.id, order.id)).returning();
    return row!;
  });
  await publish(orderEvent("order.updated", updated, { categoryIds: categoriesOf(order.items) }));
  res.json(await loadOrder(rid, order.id));
});

const moveInput = z.object({
  items: z.array(z.object({ itemId: z.number().int(), qty: z.number().int().min(1) })).min(1, "Pick what to move"),
  /** An open bill of the same table; leave out to move onto a new bill. */
  toOrderId: z.number().int().nullish(),
  newLabel: z.string().trim().max(MAX_BILL_LABEL).nullish(),
});

/**
 * Splits a table's bill: moves foods, or part of a quantity, to another of its bills or a new one.
 * Each food keeps its kitchen progress. A bill left with nothing is closed.
 */
ordersRouter.post("/orders/:id/move", BILL_STAFF, async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(moveInput, req.body);
  const sourceId = idParam(req.params.id);
  await openTableBill(rid, sourceId);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${rid})`);
    // Re-read under the lock: someone else may have just moved or settled.
    const [source] = await tx.select().from(orders).where(and(eq(orders.id, sourceId), eq(orders.restaurantId, rid)));
    if (!source || CLOSED.includes(source.status as (typeof CLOSED)[number])) throw new HttpError(409, "This bill is already closed");
    const bills = await openBills(tx, source.tableId!);
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, source.id));
    const moves = body.items.map((m) => {
      const item = items.find((i) => i.id === m.itemId);
      if (!item || m.qty > item.qty) throw new HttpError(409, "The bill changed. Check it and try again.");
      return { item, qty: m.qty };
    });
    if (new Set(moves.map((m) => m.item.id)).size !== moves.length) throw new HttpError(400, "A food is listed twice");

    let target: OrderRow;
    if (body.toOrderId) {
      const found = bills.find((b) => b.id === body.toOrderId && b.id !== source.id);
      if (!found) throw new HttpError(409, "That bill is already closed or belongs to another table");
      target = found;
    } else {
      if (moves.length === items.length && moves.every((m) => m.qty === m.item.qty)) {
        throw new HttpError(400, "That's the whole bill. Leave something on it, or move onto an existing bill.");
      }
      const mine = bills.find((b) => b.id === source.id)!;
      await labelUnlabelled(tx, bills);
      source.billLabel = mine.billLabel;
      const [created] = await tx
        .insert(orders)
        .values({
          restaurantId: rid,
          orderNo: await nextOrderNo(tx, rid),
          type: "dine_in",
          tableId: source.tableId,
          tableNo: source.tableNo,
          billLabel: freeLabel(bills, body.newLabel),
          subtotal: 0,
          total: 0,
          createdBy: req.user!.id,
        })
        .returning();
      target = created!;
    }

    for (const { item, qty } of moves) {
      if (qty === item.qty) {
        await tx.update(orderItems).set({ orderId: target.id }).where(eq(orderItems.id, item.id));
      } else {
        await tx.update(orderItems).set({ qty: item.qty - qty }).where(eq(orderItems.id, item.id));
        const { id: _id, ...copy } = item;
        await tx.insert(orderItems).values({ ...copy, orderId: target.id, qty });
      }
    }

    for (const id of [source.id, target.id]) {
      const left = await tx.select().from(orderItems).where(eq(orderItems.orderId, id));
      const subtotal = left.reduce((s, i) => s + i.price * i.qty, 0);
      const [bill] = await tx.select().from(orders).where(eq(orders.id, id));
      const discount = Math.min(bill!.discount, subtotal);
      await tx
        .update(orders)
        .set({ subtotal, discount, total: subtotal - discount, ...(left.length === 0 ? { status: "cancelled" as const } : {}) })
        .where(eq(orders.id, id));
    }
    return { sourceId: source.id, targetId: target.id, categoryIds: categoriesOf(moves.map((m) => m.item)) };
  });

  for (const id of [result.sourceId, result.targetId]) {
    await syncOrderStatus(id);
    const bill = await loadOrder(rid, id);
    await publish(orderEvent("order.updated", bill, { categoryIds: result.categoryIds, source: req.user!.role }));
  }
  res.json({ from: await loadOrder(rid, result.sourceId), to: await loadOrder(rid, result.targetId) });
});

// ---- Changing what's on a bill ----

/**
 * After foods change: the totals again. On a bill already paid, the payment follows the new total,
 * so cash and UPI still add up to it. An unpaid bill left with nothing is closed.
 */
async function rebill(tx: Tx, order: OrderRow) {
  const left = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  if (left.length === 0 && order.paymentMode) throw new HttpError(409, "A paid bill needs at least one food on it");
  const subtotal = left.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = Math.min(order.discount, subtotal);
  const total = subtotal + order.tax - discount;
  const paid: Partial<OrderRow> = {};
  if (order.paymentMode && order.paymentMode !== "card") {
    const cash =
      order.paymentMode === "cash" ? total : order.paymentMode === "upi" ? 0 : Math.min(total, Math.max(0, order.paidCash + total - order.total));
    Object.assign(paid, { paidCash: cash, paidUpi: total - cash, paymentMode: cash === total ? "cash" : cash === 0 ? "upi" : "split" });
  }
  await tx
    .update(orders)
    .set({ subtotal, discount, total, ...paid, ...(left.length === 0 ? { status: "cancelled" as const } : {}) })
    .where(eq(orders.id, order.id));
}

/** The order as it is now, held so nobody else changes the restaurant's bills meanwhile. */
async function lockOrder(tx: Tx, rid: number, id: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(${rid})`);
  const [order] = await tx.select().from(orders).where(and(eq(orders.id, id), eq(orders.restaurantId, rid)));
  if (!order) throw notFound("Order");
  if (order.status === "cancelled") throw new HttpError(409, "This order was cancelled");
  return order;
}

const isClosed = (order: OrderRow) => CLOSED.includes(order.status as (typeof CLOSED)[number]);

const nextRound = async (tx: Tx, orderId: number) => {
  const [row] = await tx.select({ last: max(orderItems.round) }).from(orderItems).where(eq(orderItems.orderId, orderId));
  return (row?.last ?? 0) + 1;
};

/** Tells every screen, and the cooks if there is new food for them. */
async function announceEdit(rid: number, orderId: number, categoryIds: number[], source: string, toCook: ItemRow[]) {
  await syncOrderStatus(orderId);
  const full = await loadOrder(rid, orderId);
  await publish(orderEvent("order.updated", full, { categoryIds, source: source as RealtimeEvent["source"] }));
  const forCooks = toCook.filter((i) => i.categoryId !== null);
  if (forCooks.length) {
    void notifyStaff(rid, { roles: ["cook"], categoryIds: categoriesOf(forCooks) }, { title: `New food to cook · #${full.orderNo}`, body: forCooks.map((i) => `${i.qty} × ${i.name}`).join(", ") });
  }
  return full;
}

/**
 * Changes the quantity or cooking note of a food on a bill; quantity 0 takes it off.
 * Waiters may only change food that isn't cooked yet. The owner, managers and cashiers may change
 * any food on any bill that wasn't cancelled, paid ones included.
 */
ordersRouter.patch("/orders/:id/items/:itemId", requireRole("owner", "manager", "cashier", "waiter"), async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(z.object({ qty: z.number().int().min(0).max(999), notes: z.string().trim().max(200).nullish() }), req.body);
  const orderId = idParam(req.params.id);
  const itemId = idParam(req.params.itemId);
  const user = req.user!;

  const result = await db.transaction(async (tx) => {
    const order = await lockOrder(tx, rid, orderId);
    const [item] = await tx.select().from(orderItems).where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, order.id)));
    if (!item) throw notFound("Item");
    const waiting = item.status === "pending" || item.status === "cooking";
    if (user.role === "waiter") {
      if (isClosed(order)) throw new HttpError(409, "This bill is already closed");
      // Water and the like never go to a cook: they stay changeable until they're carried out.
      if (!waiting && !(item.categoryId === null && item.status === "done")) {
        throw new HttpError(409, `${item.name} is already cooked. Ask the cashier to change it.`);
      }
    }
    let toCook: ItemRow[] = [];
    if (body.qty === 0) {
      await tx.delete(orderItems).where(eq(orderItems.id, item.id));
    } else if (body.qty > item.qty && !waiting && item.categoryId !== null && !isClosed(order)) {
      // More of a food that's already cooked: the extra portions still have to be made.
      toCook = await tx
        .insert(orderItems)
        .values({
          orderId: order.id,
          restaurantId: rid,
          menuItemId: item.menuItemId,
          categoryId: item.categoryId,
          name: item.name,
          price: item.price,
          qty: body.qty - item.qty,
          notes: body.notes === undefined ? item.notes : body.notes || null,
          round: await nextRound(tx, order.id),
          addedBy: user.id,
        })
        .returning();
    } else {
      await tx
        .update(orderItems)
        .set({ qty: body.qty, ...(body.notes !== undefined && waiting ? { notes: body.notes || null } : {}) })
        .where(eq(orderItems.id, item.id));
      if (body.qty > item.qty && waiting) toCook = [{ ...item, qty: body.qty - item.qty }];
    }
    await rebill(tx, order);
    return { categoryIds: categoriesOf([item]), toCook };
  });

  res.json(await announceEdit(rid, orderId, result.categoryIds, user.role, result.toCook));
});

/** The owner, managers and cashiers add food to any bill that wasn't cancelled. On a paid one it's a correction, not a new order. */
ordersRouter.post("/orders/:id/items", requireRole("owner", "manager", "cashier"), async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(z.object({ items: z.array(lineInput).min(1, "Add at least one item") }), req.body);
  const orderId = idParam(req.params.id);
  const priced = await priceLines(rid, body.items);

  const result = await db.transaction(async (tx) => {
    const order = await lockOrder(tx, rid, orderId);
    let added = await insertItems(tx, order, priced.lines, await nextRound(tx, order.id), req.user!.id);
    if (order.status === "completed") {
      const now = new Date();
      await tx.update(orderItems).set({ status: "served", doneAt: now, servedAt: now }).where(inArray(orderItems.id, added.map((i) => i.id)));
    }
    await rebill(tx, order);
    return { added, toCook: order.status === "completed" ? [] : added };
  });

  res.json(await announceEdit(rid, orderId, categoriesOf(result.added), req.user!.role, result.toCook));
});

/** Waiter took food to the table. Marks ready (done) items as served; all of them if none are named. */
ordersRouter.post("/orders/:id/serve", requireRole("owner", "manager", "cashier", "waiter"), async (req, res) => {
  const rid = restaurantId(req);
  const { itemIds } = parse(z.object({ itemIds: z.array(z.number().int()).optional() }), req.body ?? {});
  const order = await loadOrder(rid, idParam(req.params.id));
  if (order.type !== "dine_in") throw new HttpError(400, "Only table orders are served by waiters");
  const ready = order.items.filter((i) => i.status === "done" && (!itemIds || itemIds.includes(i.id)));
  if (ready.length === 0) throw new HttpError(409, "Nothing is ready to serve yet");
  await db
    .update(orderItems)
    .set({ status: "served", servedAt: new Date() })
    .where(inArray(orderItems.id, ready.map((i) => i.id)));
  const changed = await syncOrderStatus(order.id);
  await publish(orderEvent(changed ? "order.updated" : "item.updated", changed ?? order));
  res.json(await loadOrder(rid, order.id));
});

/** Takes payment for a table and frees it. Food still in the kitchen must be finished (or the order cancelled) first. */
ordersRouter.post("/orders/:id/settle", requireRole("owner", "manager", "cashier"), async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(
    z.object({
      paymentMode: z.enum(["cash", "upi", "card"]),
      discount: z.number().int().min(0).default(0),
      /** With UPI, the part of the bill the customer paid in cash; the rest is UPI. */
      cashAmount: z.number().int().min(0).default(0),
    }),
    req.body,
  );
  const order = await loadOrder(rid, idParam(req.params.id));
  if (order.type !== "dine_in") throw new HttpError(400, "Only table orders are settled here");
  if (CLOSED.includes(order.status as (typeof CLOSED)[number])) throw new HttpError(409, "This table's bill is already closed");
  const cooking = order.items.filter((i) => i.status === "pending" || i.status === "cooking");
  if (cooking.length > 0) {
    throw new HttpError(409, `${cooking.map((i) => i.name).join(", ")} still in the kitchen. Wait for it, or cancel the order.`);
  }
  const discount = Math.min(body.discount, order.subtotal);
  const total = order.subtotal - discount;
  // UPI can be split with cash; the other modes take the whole bill.
  const paidCash = body.paymentMode === "upi" ? Math.min(body.cashAmount, total) : body.paymentMode === "cash" ? total : 0;
  const paidUpi = body.paymentMode === "upi" ? total - paidCash : 0;
  const paymentMode = paidCash > 0 && paidUpi > 0 ? "split" : paidUpi > 0 ? "upi" : body.paymentMode === "card" ? "card" : "cash";
  const now = new Date();
  await db
    .update(orderItems)
    .set({ status: "served", servedAt: now })
    .where(and(eq(orderItems.orderId, order.id), eq(orderItems.status, "done")));
  const [updated] = await db
    .update(orders)
    .set({
      status: "completed",
      completedAt: now,
      paymentMode,
      paidCash,
      paidUpi,
      discount,
      total,
    })
    .where(eq(orders.id, order.id))
    .returning();
  await publish(orderEvent("order.updated", updated!));
  res.json(await loadOrder(rid, order.id));
});

// ---- Kitchen: each cook sees only the foods in their categories, oldest bill first ----

/** Cooks get their own categories; owners and managers pick one category to view. */
function resolveCategories(req: { user?: { role: string; categoryIds: number[] } }, requested: unknown): number[] {
  const user = req.user!;
  if (user.role === "cook") {
    if (user.categoryIds.length === 0) throw new HttpError(400, "No food categories are assigned to you yet. Ask your manager.");
    return user.categoryIds;
  }
  if (!["owner", "manager"].includes(user.role)) throw new HttpError(403, "The kitchen screen is for cooks");
  const id = Number(requested);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Choose a category");
  return [id];
}

ordersRouter.get("/kitchen/queue", async (req, res) => {
  const rid = restaurantId(req);
  const categoryIds = resolveCategories(req, req.query.categoryId);
  const items = await db
    .select({ item: orderItems, order: orders })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(
      and(
        eq(orderItems.restaurantId, rid),
        inArray(orderItems.categoryId, categoryIds),
        inArray(orderItems.status, ["pending", "cooking"]),
        notInArray(orders.status, [...CLOSED]),
      ),
    )
    .orderBy(asc(orders.createdAt), asc(orderItems.id));

  const tickets = new Map<number, OrderRow & { items: ItemRow[] }>();
  for (const { item, order } of items) {
    if (!tickets.has(order.id)) tickets.set(order.id, { ...order, items: [] });
    tickets.get(order.id)!.items.push(item);
  }
  res.json([...tickets.values()]);
});

/**
 * Cooked: goes straight to done, there is no start step. The kitchen screen shows one total per
 * food, so it names every portion behind that total; portions ordered since stay in the queue.
 */
ordersRouter.post("/kitchen/done", async (req, res) => {
  const rid = restaurantId(req);
  const { itemIds, part } = parse(
    z
      .object({
        itemIds: z.array(z.number().int().positive()).max(500).default([]),
        /** Only some plates of one line are cooked. */
        part: z.object({ itemId: z.number().int().positive(), qty: z.number().int().positive() }).optional(),
      })
      .refine((v) => v.itemIds.length > 0 || v.part, "Say which food is cooked"),
    req.body,
  );
  const found = await db
    .select()
    .from(orderItems)
    .where(and(inArray(orderItems.id, [...itemIds, ...(part ? [part.itemId] : [])]), eq(orderItems.restaurantId, rid)));
  if (found.length === 0) throw notFound("Item");
  for (const item of found) {
    if (item.categoryId === null) throw notFound("Item");
    if (!resolveCategories(req, item.categoryId).includes(item.categoryId)) {
      throw new HttpError(403, "This food belongs to another cook's category");
    }
  }
  const finished = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${rid})`);
    const openOrders = tx.select({ id: orders.id }).from(orders).where(and(eq(orders.restaurantId, rid), notInArray(orders.status, [...CLOSED])));
    // Only what is still waiting changes, so two cooks finishing the same food can't count it twice.
    const waiting = (ids: number[]) =>
      and(eq(orderItems.restaurantId, rid), inArray(orderItems.id, ids), inArray(orderItems.status, ["pending", "cooking"]), inArray(orderItems.orderId, openOrders));
    const cooked = { status: "done" as const, doneAt: new Date(), cookedBy: req.user!.id };
    const whole = itemIds.filter((id) => id !== part?.itemId);
    const done = whole.length ? await tx.update(orderItems).set(cooked).where(waiting(whole)).returning() : [];
    if (!part) return done;
    const [line] = await tx.select().from(orderItems).where(waiting([part.itemId]));
    if (!line) return done;
    if (part.qty >= line.qty) return [...done, ...(await tx.update(orderItems).set(cooked).where(eq(orderItems.id, line.id)).returning())];
    // The line is split: the cooked plates go on, the rest keep their place in the queue.
    await tx.update(orderItems).set({ qty: line.qty - part.qty }).where(eq(orderItems.id, line.id));
    const { id: _id, ...copy } = line;
    return [...done, ...(await tx.insert(orderItems).values({ ...copy, ...cooked, qty: part.qty }).returning())];
  });
  if (finished.length === 0) throw new HttpError(409, "This food is already finished");

  for (const orderId of new Set(finished.map((i) => i.orderId))) {
    const mine = finished.filter((i) => i.orderId === orderId);
    const changed = await syncOrderStatus(orderId);
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
    await publish(orderEvent(changed ? "order.updated" : "item.updated", order!, { categoryIds: categoriesOf(mine) }));
    if (order!.type === "dine_in") {
      void notifyStaff(rid, { roles: ["waiter"] }, { title: `Table ${tableMark(order!.tableNo, order!.billLabel)}: food ready`, body: mine.map((i) => `${i.qty} × ${i.name}`).join(", ") });
    } else if (changed?.status === "packing") {
      void notifyStaff(rid, { roles: ["packer"] }, { title: `Order #${changed.orderNo} ready to pack`, body: "All its food is cooked." });
    }
  }
  // What was marked, so it can be brought back (a split line is a new item).
  res.json({ itemIds: finished.map((i) => i.id) });
});

/** Marked cooked by mistake: puts those portions back on the cooking screen, unless they've already left the kitchen. */
ordersRouter.post("/kitchen/undo", async (req, res) => {
  const rid = restaurantId(req);
  const { itemIds } = parse(z.object({ itemIds: z.array(z.number().int().positive()).min(1).max(500) }), req.body);
  const found = await db
    .select()
    .from(orderItems)
    .where(and(inArray(orderItems.id, itemIds), eq(orderItems.restaurantId, rid)));
  if (found.length === 0) throw notFound("Item");
  for (const item of found) {
    if (item.categoryId === null) throw notFound("Item");
    if (!resolveCategories(req, item.categoryId).includes(item.categoryId)) {
      throw new HttpError(403, "This food belongs to another cook's category");
    }
  }
  const openOrders = db.select({ id: orders.id }).from(orders).where(and(eq(orders.restaurantId, rid), notInArray(orders.status, [...CLOSED])));
  const back = await db
    .update(orderItems)
    .set({ status: "pending", doneAt: null, cookedBy: null })
    .where(and(inArray(orderItems.id, found.map((i) => i.id)), eq(orderItems.status, "done"), inArray(orderItems.orderId, openOrders)))
    .returning();
  if (back.length === 0) throw new HttpError(409, "Too late to bring this back: it has been served or the order closed");

  for (const orderId of new Set(back.map((i) => i.orderId))) {
    await syncOrderStatus(orderId);
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
    await publish(orderEvent("order.updated", order!, { categoryIds: categoriesOf(back.filter((i) => i.orderId === orderId)) }));
  }
  res.json({ portions: back.reduce((n, i) => n + i.qty, 0) });
});

// ---- Packing: takeaway orders, once every cook is done ----

const packingRoles = requireRole("owner", "manager", "cashier", "packer");

ordersRouter.get("/packing/queue", packingRoles, async (req, res) => {
  const rows = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.restaurantId, restaurantId(req)),
        ne(orders.type, "dine_in"),
        inArray(orders.status, ["placed", "cooking", "packing"]),
      ),
    )
    .orderBy(asc(orders.createdAt));
  res.json(await withItems(rows));
});

ordersRouter.post("/packing/orders/:id/complete", packingRoles, async (req, res) => {
  const rid = restaurantId(req);
  const order = await loadOrder(rid, idParam(req.params.id));
  if (order.status !== "packing") throw new HttpError(409, "This order is still being cooked");
  const [updated] = await db
    .update(orders)
    .set({ status: "completed", completedAt: new Date() })
    .where(eq(orders.id, order.id))
    .returning();
  await publish(orderEvent("order.updated", updated!));
  res.json(await loadOrder(rid, order.id));
});

// ---- Reports ----

/** A date as YYYY-MM-DD in the server's (the restaurant's) time. */
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** An owner's shops side by side for a date range (inclusive): orders, sales, spending (salaries paid included) and profit. */
ordersRouter.get("/reports/shops", requireRole("owner"), async (req, res) => {
  const q = parse(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), req.query);
  if (q.to < q.from) throw new HttpError(400, "The end date is before the start date");
  const [me] = await db.select({ restaurantId: users.restaurantId }).from(users).where(eq(users.id, req.user!.id));
  const ids = await ownerShopIds(req.user!.id, me?.restaurantId ?? null);
  if (ids.length === 0) {
    res.json({ shops: [] });
    return;
  }
  const from = new Date(`${q.from}T00:00:00`);
  const to = new Date(new Date(`${q.to}T00:00:00`).getTime() + 86_400_000);
  const names = await db.select({ id: restaurants.id, name: restaurants.name }).from(restaurants).where(inArray(restaurants.id, ids));
  const sales = await db
    .select({ id: orders.restaurantId, orders: sql<number>`count(*)::int`, sales: sql<number>`coalesce(sum(${orders.total}), 0)::int` })
    .from(orders)
    .where(and(inArray(orders.restaurantId, ids), gte(orders.createdAt, from), lt(orders.createdAt, to), ne(orders.status, "cancelled")))
    .groupBy(orders.restaurantId);
  const spent = await db
    .select({ id: expenses.restaurantId, expenses: sql<number>`coalesce(sum(${expenses.amount}), 0)::int` })
    .from(expenses)
    .where(and(inArray(expenses.restaurantId, ids), gte(expenses.spentOn, q.from), sql`${expenses.spentOn} <= ${q.to}`))
    .groupBy(expenses.restaurantId);
  res.json({
    shops: ids.map((id) => {
      const s = sales.find((x) => x.id === id);
      const e = spent.find((x) => x.id === id);
      const sold = s?.sales ?? 0;
      const spending = e?.expenses ?? 0;
      return { id, name: names.find((n) => n.id === id)?.name ?? `Shop ${id}`, orders: s?.orders ?? 0, sales: sold, expenses: spending, profit: sold - spending };
    }),
  });
});

/** For the charts: sales and spending day by day for the `days` ending on `date` (oldest first), and that day's sales by hour. */
ordersRouter.get("/reports/trend", requireRole("owner", "manager"), async (req, res) => {
  const rid = restaurantId(req);
  const q = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), days: z.coerce.number().int().min(2).max(62).default(14) }), req.query);
  const end = new Date(`${q.date}T00:00:00`);
  const dayAt = (offset: number) => new Date(end.getFullYear(), end.getMonth(), end.getDate() + offset);
  const days = Array.from({ length: q.days }, (_, i) => ({ day: localDay(dayAt(i - q.days + 1)), orders: 0, sales: 0, expenses: 0 }));
  const byDay = new Map(days.map((d) => [d.day, d]));
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, sales: 0 }));

  const sold = await db
    .select({ createdAt: orders.createdAt, total: orders.total })
    .from(orders)
    .where(and(eq(orders.restaurantId, rid), ne(orders.status, "cancelled"), gte(orders.createdAt, dayAt(1 - q.days)), lt(orders.createdAt, dayAt(1))));
  for (const o of sold) {
    const day = byDay.get(localDay(o.createdAt));
    if (!day) continue;
    day.orders++;
    day.sales += o.total;
    if (day.day === q.date) {
      const hour = hours[o.createdAt.getHours()]!;
      hour.orders++;
      hour.sales += o.total;
    }
  }
  const spent = await db
    .select({ day: expenses.spentOn, total: sql<number>`sum(${expenses.amount})::int` })
    .from(expenses)
    .where(and(eq(expenses.restaurantId, rid), gte(expenses.spentOn, days[0]!.day), lt(expenses.spentOn, localDay(dayAt(1)))))
    .groupBy(expenses.spentOn);
  for (const e of spent) {
    const day = byDay.get(e.day);
    if (day) day.expenses = e.total;
  }
  res.json({ days: days.map((d) => ({ ...d, profit: d.sales - d.expenses })), hours });
});

ordersRouter.get("/reports/summary", requireRole("owner", "manager"), async (req, res) => {
  const rid = restaurantId(req);
  const q = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), req.query);
  const from = new Date(`${q.date}T00:00:00`);
  const to = new Date(from.getTime() + 86_400_000);
  const range = and(
    eq(orders.restaurantId, rid),
    gte(orders.createdAt, from),
    lt(orders.createdAt, to),
    ne(orders.status, "cancelled"),
  );

  const [totals] = await db
    .select({
      orders: sql<number>`count(*)::int`,
      revenue: sql<number>`coalesce(sum(${orders.total}), 0)::int`,
      avgMinutes: sql<number | null>`round(avg(extract(epoch from (${orders.completedAt} - ${orders.createdAt})) / 60))::int`,
    })
    .from(orders)
    .where(range);
  const byType = await db
    .select({ type: orders.type, orders: sql<number>`count(*)::int`, revenue: sql<number>`sum(${orders.total})::int` })
    .from(orders)
    .where(range)
    .groupBy(orders.type);
  const [paid] = await db
    .select({
      cash: sql<number>`coalesce(sum(${orders.paidCash}), 0)::int`,
      upi: sql<number>`coalesce(sum(${orders.paidUpi}), 0)::int`,
      card: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.paymentMode} = 'card'), 0)::int`,
      unpaid: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.paymentMode} is null), 0)::int`,
    })
    .from(orders)
    .where(range);
  const byPayment = [
    { mode: "cash", revenue: paid?.cash ?? 0 },
    { mode: "upi", revenue: paid?.upi ?? 0 },
    { mode: "card", revenue: paid?.card ?? 0 },
    { mode: null, revenue: paid?.unpaid ?? 0 },
  ].filter((p) => p.revenue > 0);
  const topItems = await db
    .select({
      name: orderItems.name,
      qty: sql<number>`sum(${orderItems.qty})::int`,
      revenue: sql<number>`sum(${orderItems.qty} * ${orderItems.price})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(range)
    .groupBy(orderItems.name)
    .orderBy(desc(sql`sum(${orderItems.qty})`))
    .limit(10);
  const byCategory = await db
    .select({
      categoryId: orderItems.categoryId,
      qty: sql<number>`sum(${orderItems.qty})::int`,
      avgCookMinutes: sql<number | null>`round(avg(extract(epoch from (${orderItems.doneAt} - ${orders.createdAt})) / 60))::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(range)
    .groupBy(orderItems.categoryId);

  const [spent] = await db
    .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)::int` })
    .from(expenses)
    .where(and(eq(expenses.restaurantId, rid), eq(expenses.spentOn, q.date)));

  res.json({ ...totals, expenses: spent?.total ?? 0, byType, byPayment, topItems, byCategory });
});
