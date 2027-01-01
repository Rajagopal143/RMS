import { Router } from "express";
import { and, desc, eq, gte, isNotNull, lt, lte, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, diningTables, expenses, orderItems, orders } from "@workspace/db";
import { requireRole, restaurantId } from "../lib/auth.js";
import { HttpError, parse } from "../lib/http.js";

/** Read-only numbers for the owner's dashboard. */
export const reportsRouter = Router();

const MAX_DAYS = 92;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-09-19");

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function localDay(value: string): Date {
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime()) || dayKey(d) !== value) throw new HttpError(400, "That date doesn't exist");
  return d;
}

/**
 * Order time on the restaurant's clock. Day boundaries come from this server's timezone, as in the
 * other reports, and the database may run in a different one.
 */
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const localTime = sql`(${orders.createdAt} at time zone ${timezone})`;

/** Amounts are summed as float8: exact far beyond any restaurant's sales, where int4 overflows at ₹2.1 crore. */
const sumOf = (value: SQL | typeof orders.total) => sql<number>`coalesce(sum(${value}), 0)::float8`;

const ordersBetween = (rid: number, from: Date, to: Date) =>
  and(eq(orders.restaurantId, rid), gte(orders.createdAt, from), lt(orders.createdAt, to));

async function periodTotals(rid: number, from: Date, to: Date) {
  const kept = sql`${orders.status} <> 'cancelled'`;
  const [totals] = await db
    .select({
      orders: sql<number>`(count(*) filter (where ${kept}))::int`,
      revenue: sql<number>`coalesce(sum(${orders.total}) filter (where ${kept}), 0)::float8`,
      completed: sql<number>`(count(*) filter (where ${orders.status} = 'completed'))::int`,
      cancelled: sql<number>`(count(*) filter (where ${orders.status} = 'cancelled'))::int`,
      discount: sql<number>`coalesce(sum(${orders.discount}) filter (where ${kept}), 0)::float8`,
      avgMinutes: sql<number | null>`round(avg(extract(epoch from (${orders.completedAt} - ${orders.createdAt})) / 60) filter (where ${kept}))::int`,
      customers: sql<number>`(count(distinct nullif(trim(${orders.customerPhone}), '')) filter (where ${kept}))::int`,
    })
    .from(orders)
    .where(ordersBetween(rid, from, to));
  const [spent] = await db
    .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)::float8` })
    .from(expenses)
    .where(
      and(
        eq(expenses.restaurantId, rid),
        gte(expenses.spentOn, dayKey(from)),
        // `to` is exclusive, so the last day counted is the one containing the moment before it.
        lte(expenses.spentOn, dayKey(new Date(to.getTime() - 1))),
      ),
    );
  return { ...totals!, expenses: spent?.total ?? 0 };
}

/** Sales per bucket of the restaurant's local time, keyed by the formatted bucket. */
async function salesBy(format: "HH24" | "YYYY-MM-DD" | "YYYY-MM", rid: number, from: Date, to: Date) {
  const rows = await db
    .select({ key: sql<string>`to_char(${localTime}, ${format})`, revenue: sumOf(orders.total), orders: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(ordersBetween(rid, from, to), ne(orders.status, "cancelled")))
    .groupBy(sql`1`);
  return new Map(rows.map((r) => [r.key, r]));
}

reportsRouter.get("/reports/overview", requireRole("owner", "manager"), async (req, res) => {
  const rid = restaurantId(req);
  const q = parse(z.object({ from: isoDate, to: isoDate }), req.query);
  const from = localDay(q.from);
  const lastDay = localDay(q.to);
  if (lastDay < from) throw new HttpError(400, "The start date must be before the end date");
  const to = addDays(lastDay, 1);
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  if (days > MAX_DAYS) throw new HttpError(400, `Pick a range of up to ${MAX_DAYS} days`);

  // Compare like with like: today until now against yesterday until this time.
  const now = new Date();
  const partial = now >= from && now < to;
  const previousFrom = addDays(from, -days);
  const previousTo = partial ? new Date(previousFrom.getTime() + (now.getTime() - from.getTime())) : from;

  const hourly = days === 1;
  const format = hourly ? "HH24" : "YYYY-MM-DD";
  const keysFrom = (start: Date) =>
    hourly ? Array.from({ length: 24 }, (_, h) => pad(h)) : Array.from({ length: days }, (_, i) => dayKey(addDays(start, i)));
  const previousBuckets = hourly
    ? Math.ceil((previousTo.getTime() - previousFrom.getTime()) / 3_600_000)
    : Math.ceil((previousTo.getTime() - previousFrom.getTime()) / 86_400_000);

  const range = and(ordersBetween(rid, from, to), ne(orders.status, "cancelled"));
  const monthsFrom = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const monthKeys = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(monthsFrom.getFullYear(), monthsFrom.getMonth() + i, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  });

  const [current, previous, series, previousSeries, hours, months, byType, byPayment, topItems, byCategory, openOrders, tables] = await Promise.all([
    periodTotals(rid, from, to),
    periodTotals(rid, previousFrom, previousTo),
    salesBy(format, rid, from, to),
    salesBy(format, rid, previousFrom, previousTo),
    salesBy("HH24", rid, from, to),
    salesBy("YYYY-MM", rid, monthsFrom, addDays(now, 1)),
    db
      .select({ type: orders.type, orders: sql<number>`count(*)::int`, revenue: sumOf(orders.total) })
      .from(orders)
      .where(range)
      .groupBy(orders.type)
      .orderBy(desc(sumOf(orders.total))),
    db
      .select({ mode: orders.paymentMode, orders: sql<number>`count(*)::int`, revenue: sumOf(orders.total) })
      .from(orders)
      .where(range)
      .groupBy(orders.paymentMode)
      .orderBy(desc(sumOf(orders.total))),
    db
      .select({
        name: orderItems.name,
        qty: sql<number>`sum(${orderItems.qty})::int`,
        revenue: sumOf(sql`${orderItems.qty} * ${orderItems.price}`),
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(range)
      .groupBy(orderItems.name)
      .orderBy(desc(sql`sum(${orderItems.qty})`), orderItems.name)
      .limit(10),
    db
      .select({
        categoryId: orderItems.categoryId,
        qty: sql<number>`sum(${orderItems.qty})::int`,
        revenue: sumOf(sql`${orderItems.qty} * ${orderItems.price}`),
        avgCookMinutes: sql<number | null>`round(avg(extract(epoch from (${orderItems.doneAt} - ${orders.createdAt})) / 60))::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(range)
      .groupBy(orderItems.categoryId)
      .orderBy(desc(sumOf(sql`${orderItems.qty} * ${orderItems.price}`))),
    db
      .select({ status: orders.status, count: sql<number>`count(*)::int`, value: sumOf(orders.total) })
      .from(orders)
      .where(and(eq(orders.restaurantId, rid), notInArray(orders.status, ["completed", "cancelled"])))
      .groupBy(orders.status),
    db
      .select({
        total: sql<number>`count(distinct ${diningTables.id})::int`,
        occupied: sql<number>`count(distinct ${orders.tableId})::int`,
      })
      .from(diningTables)
      .leftJoin(
        orders,
        and(eq(orders.tableId, diningTables.id), isNotNull(orders.tableId), notInArray(orders.status, ["completed", "cancelled"])),
      )
      .where(and(eq(diningTables.restaurantId, rid), eq(diningTables.isActive, true))),
  ]);

  const previousKeys = keysFrom(previousFrom);
  const countOf = (...statuses: string[]) => openOrders.filter((o) => statuses.includes(o.status)).reduce((n, o) => n + o.count, 0);

  res.json({
    bucket: hourly ? "hour" : "day",
    current,
    previous: { ...previous, from: dayKey(previousFrom), to: dayKey(new Date(previousTo.getTime() - 1)), partial },
    series: keysFrom(from).map((key, i) => ({
      key,
      revenue: series.get(key)?.revenue ?? 0,
      orders: series.get(key)?.orders ?? 0,
      previous: i < previousBuckets ? (previousSeries.get(previousKeys[i]!)?.revenue ?? 0) : null,
    })),
    byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, orders: hours.get(pad(hour))?.orders ?? 0 })),
    monthly: monthKeys.map((month) => ({ month, revenue: months.get(month)?.revenue ?? 0, orders: months.get(month)?.orders ?? 0 })),
    byType,
    byPayment,
    topItems,
    byCategory,
    live: {
      queued: countOf("placed"),
      cooking: countOf("cooking"),
      ready: countOf("packing", "serving"),
      awaitingBill: countOf("served"),
      openValue: openOrders.reduce((s, o) => s + o.value, 0),
      tablesOccupied: tables[0]?.occupied ?? 0,
      tablesTotal: tables[0]?.total ?? 0,
    },
  });
});
