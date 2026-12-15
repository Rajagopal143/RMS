import { Router } from "express";
import bcrypt from "bcryptjs";
import { and, count, desc, eq, gt, gte, lt, max, ne, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { categories, db, diningTables, expenses, menuItems, orderItems, orders, ownerRestaurants, plans, printers, restaurantFeatures, restaurants, subscriptions, users, voicePricing, voiceSessions } from "@workspace/db";
import { FEATURES, type FeatureKey } from "@workspace/shared/features";
import { activeSubscription, requireAuth, requireRole } from "../lib/auth.js";
import { featureStates, resetFeature } from "../lib/features.js";
import { currentPricing, monthRange, usageTotals } from "../lib/voice.js";
import { HttpError, idParam, notFound, parse } from "../lib/http.js";

/** Platform owner (super admin): plans, restaurants and their subscriptions. */
export const platformRouter = Router();
platformRouter.use(requireAuth, requireRole("super_admin"));

const planInput = z.object({
  name: z.string().trim().min(1),
  price: z.number().int().min(0),
  durationDays: z.number().int().min(1),
  maxStaff: z.number().int().min(1),
  isActive: z.boolean().optional(),
});

platformRouter.get("/plans", async (_req, res) => {
  res.json(await db.select().from(plans).orderBy(plans.price));
});

platformRouter.post("/plans", async (req, res) => {
  const [plan] = await db.insert(plans).values(parse(planInput, req.body)).returning();
  res.status(201).json(plan);
});

platformRouter.patch("/plans/:id", async (req, res) => {
  const [plan] = await db
    .update(plans)
    .set(parse(planInput.partial(), req.body))
    .where(eq(plans.id, idParam(req.params.id)))
    .returning();
  if (!plan) throw notFound("Plan");
  res.json(plan);
});

/** Latest subscription per restaurant, joined with plan name. */
async function latestSubscriptions() {
  const rows = await db
    .select({ sub: subscriptions, planName: plans.name })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .orderBy(desc(subscriptions.endsAt));
  const byRestaurant = new Map<number, (typeof rows)[number]["sub"] & { planName: string }>();
  for (const r of rows) {
    if (!byRestaurant.has(r.sub.restaurantId)) byRestaurant.set(r.sub.restaurantId, { ...r.sub, planName: r.planName });
  }
  return byRestaurant;
}

platformRouter.get("/restaurants", async (_req, res) => {
  const list = await db.select().from(restaurants).orderBy(desc(restaurants.createdAt));
  const owners = await db.select().from(users).where(eq(users.role, "owner"));
  const links = await db.select().from(ownerRestaurants);
  const subs = await latestSubscriptions();
  res.json(
    list.map((r) => {
      const owner = owners.find((o) => o.restaurantId === r.id);
      // Owners whose own login is another shop but who also run this one.
      const linked = links.filter((l) => l.restaurantId === r.id).map((l) => owners.find((o) => o.id === l.userId)).filter((o) => !!o);
      const sub = subs.get(r.id) ?? null;
      const expired = sub && (sub.status !== "active" || sub.endsAt <= new Date());
      return {
        ...r,
        ownerEmail: owner?.email ?? owner?.username ?? linked[0]?.email ?? linked[0]?.username ?? null,
        ownerName: owner?.name ?? linked[0]?.name ?? null,
        linkedOwners: linked.map((o) => ({ id: o.id, name: o.name, login: o.email ?? o.username })),
        owner: owner ? { id: owner.id, name: owner.name, email: owner.email, username: owner.username } : null,
        subscription: sub && { ...sub, status: expired && sub.status === "active" ? "expired" : sub.status },
      };
    }),
  );
});

const restaurantInput = z.object({
  name: z.string().trim().min(1),
  phone: z.string().trim().nullish(),
  address: z.string().trim().nullish(),
  gstin: z.string().trim().nullish(),
});

platformRouter.post("/restaurants", async (req, res) => {
  const body = parse(
    restaurantInput.extend({
      planId: z.number().int(),
      // A new owner login, or an owner who already runs another shop.
      owner: z.union([
        z.object({ userId: z.number().int() }),
        z.object({
          name: z.string().trim().min(1),
          email: z.email().trim().toLowerCase(),
          password: z.string().min(6, "Use at least 6 characters"),
        }),
      ]),
    }),
    req.body,
  );
  const [plan] = await db.select().from(plans).where(eq(plans.id, body.planId));
  if (!plan) throw notFound("Plan");
  const owner = body.owner;
  if ("userId" in owner) {
    const [existing] = await db.select().from(users).where(and(eq(users.id, owner.userId), eq(users.role, "owner")));
    if (!existing) throw notFound("Owner");
  }
  const passwordHash = "password" in owner ? await bcrypt.hash(owner.password, 10) : null;

  const restaurant = await db.transaction(async (tx) => {
    const [r] = await tx
      .insert(restaurants)
      .values({ name: body.name, phone: body.phone, address: body.address, gstin: body.gstin })
      .returning();
    if ("userId" in owner) await tx.insert(ownerRestaurants).values({ userId: owner.userId, restaurantId: r!.id });
    else await tx.insert(users).values({ email: owner.email, name: owner.name, role: "owner", restaurantId: r!.id, passwordHash: passwordHash! });
    const now = new Date();
    await tx.insert(subscriptions).values({
      restaurantId: r!.id,
      planId: plan.id,
      startsAt: now,
      endsAt: new Date(now.getTime() + plan.durationDays * 86_400_000),
      amount: plan.price,
    });
    return r!;
  });
  res.status(201).json(restaurant);
});

platformRouter.patch("/restaurants/:id", async (req, res) => {
  const body = parse(restaurantInput.partial().extend({ isActive: z.boolean().optional() }), req.body);
  const [r] = await db.update(restaurants).set(body).where(eq(restaurants.id, idParam(req.params.id))).returning();
  if (!r) throw notFound("Restaurant");
  res.json(r);
});

/** One restaurant at a glance: staff against the plan limit, menu, tables, printers and how much it is being used. */
platformRouter.get("/restaurants/:id/overview", async (req, res) => {
  const rid = idParam(req.params.id);
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, rid));
  if (!r) throw notFound("Restaurant");
  const staff = await db.select({ role: users.role, n: count() }).from(users).where(and(eq(users.restaurantId, rid), eq(users.isActive, true))).groupBy(users.role);
  const total = async (table: typeof menuItems | typeof diningTables | typeof printers) => {
    const [row] = await db.select({ n: count() }).from(table).where(eq(table.restaurantId, rid));
    return row?.n ?? 0;
  };
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [all] = await db.select({ n: count(), last: max(orders.createdAt) }).from(orders).where(eq(orders.restaurantId, rid));
  const [month] = await db
    .select({ n: count(), sales: sql<number>`coalesce(sum(${orders.total}), 0)::int` })
    .from(orders)
    .where(and(eq(orders.restaurantId, rid), gte(orders.createdAt, monthStart), ne(orders.status, "cancelled")));
  const [open] = await db.select({ n: count() }).from(orders).where(and(eq(orders.restaurantId, rid), notInArray(orders.status, ["completed", "cancelled"])));
  const sub = await activeSubscription(rid);
  const [plan] = sub ? await db.select().from(plans).where(eq(plans.id, sub.planId)) : [];
  const byRole = Object.fromEntries(staff.map((s) => [s.role, s.n]));
  res.json({
    staffByRole: byRole,
    staffLogins: staff.filter((s) => s.role !== "owner").reduce((n, s) => n + s.n, 0),
    maxStaff: plan?.maxStaff ?? null,
    dishes: await total(menuItems),
    tables: await total(diningTables),
    printers: await total(printers),
    orders: all?.n ?? 0,
    lastOrderAt: all?.last ?? null,
    ordersThisMonth: month?.n ?? 0,
    salesThisMonth: month?.sales ?? 0,
    openOrders: open?.n ?? 0,
    createdAt: r.createdAt,
  });
});

const dayIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Everything about one restaurant in one read: for the platform owner's view page. */
platformRouter.get("/restaurants/:id/profile", async (req, res) => {
  const rid = idParam(req.params.id);
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, rid));
  if (!restaurant) throw notFound("Restaurant");

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  // People: logins by role (never their passwords), and which categories each cook covers.
  const cats = await db.select().from(categories).where(eq(categories.restaurantId, rid)).orderBy(categories.sortOrder, categories.id);
  const people = await db.select().from(users).where(eq(users.restaurantId, rid)).orderBy(users.role, users.name);
  const staff = people.map((u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
    categories: cats.filter((c) => u.categoryIds.includes(c.id)).map((c) => c.name),
  }));

  // Menu.
  const dishes = await db
    .select({ categoryId: menuItems.categoryId, n: count(), veg: sql<number>`count(*) filter (where ${menuItems.isVeg})::int`, soldOut: sql<number>`count(*) filter (where not ${menuItems.isAvailable})::int` })
    .from(menuItems)
    .where(eq(menuItems.restaurantId, rid))
    .groupBy(menuItems.categoryId);
  const cooks = people.filter((u) => u.role === "cook" && u.isActive);
  const menu = {
    dishes: dishes.reduce((n, d) => n + d.n, 0),
    veg: dishes.reduce((n, d) => n + d.veg, 0),
    soldOut: dishes.reduce((n, d) => n + d.soldOut, 0),
    uncategorised: dishes.find((d) => d.categoryId === null)?.n ?? 0,
    categories: cats.map((c) => ({ id: c.id, name: c.name, color: c.color, dishes: dishes.find((d) => d.categoryId === c.id)?.n ?? 0, cooks: cooks.filter((u) => u.categoryIds.includes(c.id)).length })),
  };

  const [tableTotals] = await db.select({ n: count(), seats: sql<number>`coalesce(sum(${diningTables.seats}), 0)::int` }).from(diningTables).where(and(eq(diningTables.restaurantId, rid), eq(diningTables.isActive, true)));
  const printerRows = await db.select().from(printers).where(eq(printers.restaurantId, rid)).orderBy(printers.id);

  // Orders and sales (cancelled orders don't count).
  const live = and(eq(orders.restaurantId, rid), ne(orders.status, "cancelled"));
  const totals = async (from?: Date, to?: Date) => {
    const [row] = await db
      .select({ orders: count(), sales: sql<number>`coalesce(sum(${orders.total}), 0)::int` })
      .from(orders)
      .where(and(live, from ? gte(orders.createdAt, from) : undefined, to ? lt(orders.createdAt, to) : undefined));
    return { orders: row?.orders ?? 0, sales: row?.sales ?? 0 };
  };
  const monthWhere = and(live, gte(orders.createdAt, monthStart));
  const byType = await db.select({ type: orders.type, orders: count(), sales: sql<number>`coalesce(sum(${orders.total}), 0)::int` }).from(orders).where(monthWhere).groupBy(orders.type);
  const [paid] = await db
    .select({
      cash: sql<number>`coalesce(sum(${orders.paidCash}), 0)::int`,
      upi: sql<number>`coalesce(sum(${orders.paidUpi}), 0)::int`,
      card: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.paymentMode} = 'card'), 0)::int`,
      unpaid: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.paymentMode} is null), 0)::int`,
    })
    .from(orders)
    .where(monthWhere);
  const topDishes = await db
    .select({ name: orderItems.name, qty: sql<number>`sum(${orderItems.qty})::int`, sales: sql<number>`sum(${orderItems.qty} * ${orderItems.price})::int` })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(monthWhere)
    .groupBy(orderItems.name)
    .orderBy(desc(sql`sum(${orderItems.qty})`))
    .limit(5);
  const [open] = await db.select({ n: count() }).from(orders).where(and(eq(orders.restaurantId, rid), notInArray(orders.status, ["completed", "cancelled"])));
  const [last] = await db.select({ at: max(orders.createdAt) }).from(orders).where(eq(orders.restaurantId, rid));
  const thisMonth = await totals(monthStart);

  // Spending (salaries paid are expenses too).
  const spent = async (from?: string) => {
    const [row] = await db
      .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)::int` })
      .from(expenses)
      .where(and(eq(expenses.restaurantId, rid), from ? gte(expenses.spentOn, from) : undefined));
    return row?.total ?? 0;
  };

  // Voice: the last six months, with Google's cost and what is billed.
  const monthKey = sql<string>`to_char(${voiceSessions.startedAt}, 'YYYY-MM')`;
  const voiceMonths = await db
    .select({ month: monthKey, ...usageTotals })
    .from(voiceSessions)
    .where(and(eq(voiceSessions.restaurantId, rid), gte(voiceSessions.startedAt, sixMonthsAgo)))
    .groupBy(monthKey)
    .orderBy(desc(monthKey));

  res.json({
    restaurant,
    staff,
    menu,
    tables: { count: tableTotals?.n ?? 0, seats: tableTotals?.seats ?? 0 },
    printers: printerRows.map((p) => ({
      id: p.id,
      name: p.name,
      purpose: p.purpose,
      connection: p.connection,
      address: p.address,
      paperWidth: p.paperWidth,
      paperHeight: p.paperHeight,
      isActive: p.isActive,
      categories: cats.filter((c) => p.categoryIds.includes(c.id)).map((c) => c.name),
    })),
    orders: {
      today: await totals(todayStart),
      thisMonth,
      lastMonth: await totals(lastMonthStart, monthStart),
      allTime: await totals(),
      average: thisMonth.orders ? Math.round(thisMonth.sales / thisMonth.orders) : 0,
      byType,
      payment: { cash: paid?.cash ?? 0, upi: paid?.upi ?? 0, card: paid?.card ?? 0, unpaid: paid?.unpaid ?? 0 },
      topDishes,
      open: open?.n ?? 0,
      lastAt: last?.at ?? null,
    },
    expenses: { thisMonth: await spent(dayIso(monthStart)), allTime: await spent() },
    voice: { months: voiceMonths.map(roundMoney) },
  });
});

/** Changes the restaurant's owner login: their name, username and email. */
platformRouter.patch("/restaurants/:id/owner", async (req, res) => {
  const rid = idParam(req.params.id);
  const body = parse(
    z.object({
      name: z.string().trim().min(1).optional(),
      username: z.union([z.literal("").transform(() => null), z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, "Use 3 to 30 letters, numbers, dots, dashes or underscores")]).nullish(),
      email: z.union([z.literal("").transform(() => null), z.email().trim().toLowerCase()]).nullish(),
    }),
    req.body,
  );
  const [owner] = await db.select().from(users).where(and(eq(users.restaurantId, rid), eq(users.role, "owner")));
  if (!owner) throw notFound("Owner");
  const username = body.username === undefined ? owner.username : body.username;
  const email = body.email === undefined ? owner.email : body.email;
  if (!username && !email) throw new HttpError(400, "The owner needs a username or an email to sign in with");
  for (const [column, value] of [["username", username], ["email", email]] as const) {
    if (!value || value === owner[column]) continue;
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users[column], value));
    if (taken) throw new HttpError(409, `Another login already uses that ${column}`);
  }
  const [updated] = await db.update(users).set({ name: body.name ?? owner.name, username, email }).where(eq(users.id, owner.id)).returning();
  res.json({ id: updated!.id, name: updated!.name, username: updated!.username, email: updated!.email });
});

/** Removes a restaurant and everything under it (staff, menu, orders, expenses). The caller must type its name. */
platformRouter.delete("/restaurants/:id", async (req, res) => {
  const rid = idParam(req.params.id);
  const { confirm } = parse(z.object({ confirm: z.string() }), req.body);
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, rid));
  if (!r) throw notFound("Restaurant");
  if (confirm.trim() !== r.name.trim()) throw new HttpError(400, "Type the restaurant's exact name to delete it");
  await db.delete(restaurants).where(eq(restaurants.id, rid));
  res.status(204).end();
});

/** Every owner login, with the shop it belongs to, for picking an owner who runs more than one shop. */
platformRouter.get("/owners", async (_req, res) => {
  const owners = await db
    .select({ id: users.id, name: users.name, email: users.email, username: users.username, restaurantId: users.restaurantId, restaurant: restaurants.name })
    .from(users)
    .leftJoin(restaurants, eq(restaurants.id, users.restaurantId))
    .where(eq(users.role, "owner"))
    .orderBy(users.name);
  res.json(owners.map((o) => ({ id: o.id, name: o.name, login: o.email ?? o.username, restaurantId: o.restaurantId, restaurant: o.restaurant })));
});

/** Lets an owner of another shop run this one too, with the same login. */
platformRouter.post("/restaurants/:id/owners", async (req, res) => {
  const rid = idParam(req.params.id);
  const { userId } = parse(z.object({ userId: z.number().int() }), req.body);
  const [owner] = await db.select().from(users).where(and(eq(users.id, userId), eq(users.role, "owner")));
  if (!owner) throw notFound("Owner");
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, rid));
  if (!restaurant) throw notFound("Restaurant");
  if (owner.restaurantId === rid) throw new HttpError(409, `${owner.name} already owns ${restaurant.name}`);
  await db.insert(ownerRestaurants).values({ userId, restaurantId: rid }).onConflictDoNothing();
  res.status(204).end();
});

platformRouter.delete("/restaurants/:id/owners/:userId", async (req, res) => {
  const removed = await db
    .delete(ownerRestaurants)
    .where(and(eq(ownerRestaurants.restaurantId, idParam(req.params.id)), eq(ownerRestaurants.userId, idParam(req.params.userId))))
    .returning({ id: ownerRestaurants.id });
  if (removed.length === 0) throw notFound("Owner link");
  res.status(204).end();
});

platformRouter.post("/restaurants/:id/owner-password", async (req, res) => {
  const { password } = parse(z.object({ password: z.string().min(6, "Use at least 6 characters") }), req.body);
  const updated = await db
    .update(users)
    .set({ passwordHash: await bcrypt.hash(password, 10) })
    .where(and(eq(users.restaurantId, idParam(req.params.id)), eq(users.role, "owner")))
    .returning({ id: users.id });
  if (updated.length === 0) throw notFound("Owner");
  res.status(204).end();
});

platformRouter.get("/restaurants/:id/subscriptions", async (req, res) => {
  const rows = await db
    .select({ sub: subscriptions, planName: plans.name })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(eq(subscriptions.restaurantId, idParam(req.params.id)))
    .orderBy(desc(subscriptions.startsAt));
  res.json(rows.map((r) => ({ ...r.sub, planName: r.planName })));
});

/** Renew: the new period starts when the current one ends (or now, if it already lapsed). */
platformRouter.post("/restaurants/:id/subscriptions", async (req, res) => {
  const restaurantId = idParam(req.params.id);
  const body = parse(z.object({ planId: z.number().int(), amount: z.number().int().min(0).optional() }), req.body);
  const [plan] = await db.select().from(plans).where(eq(plans.id, body.planId));
  if (!plan) throw notFound("Plan");
  const [current] = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.restaurantId, restaurantId),
        eq(subscriptions.status, "active"),
        gt(subscriptions.endsAt, new Date()),
      ),
    )
    .orderBy(desc(subscriptions.endsAt))
    .limit(1);
  const startsAt = current?.endsAt ?? new Date();
  const [sub] = await db
    .insert(subscriptions)
    .values({
      restaurantId,
      planId: plan.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + plan.durationDays * 86_400_000),
      amount: body.amount ?? plan.price,
    })
    .returning();
  res.status(201).json(sub);
});

platformRouter.post("/subscriptions/:id/cancel", async (req, res) => {
  const [sub] = await db
    .update(subscriptions)
    .set({ status: "cancelled" })
    .where(eq(subscriptions.id, idParam(req.params.id)))
    .returning();
  if (!sub) throw notFound("Subscription");
  res.json(sub);
});

// ---- Features per restaurant: on/off, and deleting a feature's data ----

const featureKey = z.enum(FEATURES.map((f) => f.key) as [FeatureKey, ...FeatureKey[]]);

async function restaurantById(id: number) {
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, id));
  if (!r) throw notFound("Restaurant");
  return r;
}

platformRouter.get("/restaurants/:id/features", async (req, res) => {
  const r = await restaurantById(idParam(req.params.id));
  res.json(await featureStates(r.id));
});

platformRouter.put("/restaurants/:id/features/:key", async (req, res) => {
  const r = await restaurantById(idParam(req.params.id));
  const key = parse(featureKey, req.params.key);
  const { enabled } = parse(z.object({ enabled: z.boolean() }), req.body);
  await db
    .insert(restaurantFeatures)
    .values({ restaurantId: r.id, feature: key, enabled })
    .onConflictDoUpdate({ target: [restaurantFeatures.restaurantId, restaurantFeatures.feature], set: { enabled } });
  res.json(await featureStates(r.id));
});

/** Deletes a feature's data for good. The restaurant's name must be typed back to confirm. */
platformRouter.post("/restaurants/:id/features/:key/reset", async (req, res) => {
  const r = await restaurantById(idParam(req.params.id));
  const key = parse(featureKey, req.params.key);
  const { confirm } = parse(z.object({ confirm: z.string() }), req.body);
  if (confirm.trim() !== r.name.trim()) throw new HttpError(400, "Type the restaurant's name exactly to confirm");
  const deleted = await resetFeature(r.id, key);
  res.json({ deleted, features: await featureStates(r.id) });
});

// ---- Voice: what each restaurant used, and the prices behind its bill ----

platformRouter.get("/voice/pricing", async (_req, res) => {
  res.json(await currentPricing());
});

const price = z.number().min(0).max(1000);

/** Applies to conversations from now on; past ones keep the prices they happened at. */
platformRouter.put("/voice/pricing", async (req, res) => {
  const body = parse(
    z.object({ marginPercent: z.number().min(0).max(1000), usdInr: z.number().min(1).max(1000), textInUsd: price, audioInUsd: price, imageInUsd: price, textOutUsd: price, audioOutUsd: price }),
    req.body,
  );
  await currentPricing();
  const [row] = await db.update(voicePricing).set({ ...body, updatedAt: new Date() }).where(eq(voicePricing.id, 1)).returning();
  res.json(row);
});

const monthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-12") });
const roundMoney = <T extends { googlePaise: number; chargePaise: number }>(row: T) => ({
  ...row,
  googlePaise: Math.round(row.googlePaise),
  chargePaise: Math.round(row.chargePaise),
});

/** Every restaurant that used voice in a month, biggest bill first. */
platformRouter.get("/voice/usage", async (req, res) => {
  const { month } = parse(monthQuery, req.query);
  const { start, end } = monthRange(month);
  const rows = await db
    .select({ restaurantId: restaurants.id, name: restaurants.name, ...usageTotals })
    .from(voiceSessions)
    .innerJoin(restaurants, eq(restaurants.id, voiceSessions.restaurantId))
    .where(and(gte(voiceSessions.startedAt, start), lt(voiceSessions.startedAt, end)))
    .groupBy(restaurants.id, restaurants.name)
    .orderBy(desc(usageTotals.chargePaise));
  res.json(rows.map(roundMoney));
});

/** One restaurant's conversations in a month. */
platformRouter.get("/voice/usage/:id", async (req, res) => {
  const { month } = parse(monthQuery, req.query);
  const { start, end } = monthRange(month);
  const rows = await db
    .select({ id: voiceSessions.id, startedAt: voiceSessions.startedAt, by: users.name, model: voiceSessions.model, marginPercent: voiceSessions.marginPercent, ...usageTotals })
    .from(voiceSessions)
    .leftJoin(users, eq(users.id, voiceSessions.userId))
    .where(and(eq(voiceSessions.restaurantId, idParam(req.params.id)), gte(voiceSessions.startedAt, start), lt(voiceSessions.startedAt, end)))
    .groupBy(voiceSessions.id, users.name)
    .orderBy(desc(voiceSessions.startedAt))
    .limit(200);
  res.json(rows.map(roundMoney));
});

platformRouter.get("/stats", async (_req, res) => {
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(restaurants);
  const subs = await latestSubscriptions();
  const now = Date.now();
  const soon = now + 7 * 86_400_000;
  let active = 0;
  let expiringSoon = 0;
  for (const s of subs.values()) {
    const end = s.endsAt.getTime();
    if (s.status === "active" && end > now) {
      active++;
      if (end < soon) expiringSoon++;
    }
  }
  const [{ revenue } = { revenue: 0 }] = await db
    .select({ revenue: sql<number>`coalesce(sum(${subscriptions.amount}), 0)::int` })
    .from(subscriptions)
    .where(sql`${subscriptions.status} <> 'cancelled'`);
  res.json({ restaurants: total, active, expired: total - active, expiringSoon, revenue });
});
