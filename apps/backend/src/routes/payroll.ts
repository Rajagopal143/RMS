import { Router } from "express";
import { and, asc, between, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { attendance, db, expenses, expenseTags, orders, salaryPayments, users } from "@workspace/db";
import { requireRole, restaurantId, type Role } from "../lib/auth.js";
import { assertRoom } from "../lib/features.js";
import { HttpError, idParam, notFound, parse } from "../lib/http.js";

/** Attendance, salaries (paid salaries are also expenses) and the month-by-month profit report. */
export const payrollRouter = Router();

const managers = requireRole("owner", "manager");
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-30");
const isoMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-11");

// Days and months follow the server's time zone, which is the restaurant's.
const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localMonth = (d = new Date()) => localDay(d).slice(0, 7);

function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const days = new Date(y, m, 0).getDate();
  return { days, from: `${month}-01`, to: `${month}-${pad(days)}`, start: new Date(y, m - 1, 1), end: new Date(y, m, 1) };
}

async function staffMember(rid: number, userId: number) {
  const [user] = await db.select().from(users).where(and(eq(users.id, userId), eq(users.restaurantId, rid), ne(users.role, "owner")));
  if (!user) throw notFound("Staff member");
  return user;
}

/** A manager can't set their own or another manager's pay or attendance; only the owner can. */
function checkMayManage(actor: Role, target: Role) {
  if (target === "manager" && actor !== "owner") throw new HttpError(403, "Only the owner can manage a manager's attendance and salary");
}

const staffList = (rid: number) =>
  db
    .select({ id: users.id, name: users.name, role: users.role, isActive: users.isActive, payType: users.payType, payRate: users.payRate, createdAt: users.createdAt })
    .from(users)
    .where(and(eq(users.restaurantId, rid), ne(users.role, "owner")))
    .orderBy(asc(users.name));

// ---- Attendance ----

/** Everyone's attendance for one day. */
payrollRouter.get("/attendance", managers, async (req, res) => {
  const rid = restaurantId(req);
  const { day } = parse(z.object({ day: isoDay }), req.query);
  const marks = await db.select().from(attendance).where(and(eq(attendance.restaurantId, rid), eq(attendance.day, day)));
  const staff = await staffList(rid);
  res.json(
    staff
      .filter((s) => s.isActive || marks.some((m) => m.userId === s.id))
      .map((s) => ({ userId: s.id, name: s.name, role: s.role, record: marks.find((m) => m.userId === s.id) ?? null })),
  );
});

const markInput = z.object({
  userId: z.number().int(),
  day: isoDay,
  status: z.enum(["present", "half", "absent", "leave"]),
  note: z.string().trim().nullish(),
});

payrollRouter.put("/attendance", managers, async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(markInput, req.body);
  const target = await staffMember(rid, body.userId);
  checkMayManage(req.user!.role, target.role);
  if (body.day > localDay() && body.status !== "leave") throw new HttpError(400, "Only leave can be marked ahead of time");
  const [existing] = await db.select().from(attendance).where(and(eq(attendance.userId, body.userId), eq(attendance.day, body.day)));
  if (!existing) await assertRoom(rid, "payroll");
  const [row] = await db
    .insert(attendance)
    .values({ ...body, restaurantId: rid, markedBy: req.user!.id })
    .onConflictDoUpdate({
      target: [attendance.userId, attendance.day],
      set: { status: body.status, note: body.note, markedBy: req.user!.id },
    })
    .returning();
  res.json(row);
});

payrollRouter.delete("/attendance", managers, async (req, res) => {
  const rid = restaurantId(req);
  const q = parse(z.object({ userId: z.coerce.number().int(), day: isoDay }), req.query);
  const target = await staffMember(rid, q.userId);
  checkMayManage(req.user!.role, target.role);
  await db.delete(attendance).where(and(eq(attendance.restaurantId, rid), eq(attendance.userId, q.userId), eq(attendance.day, q.day)));
  res.status(204).end();
});

// Staff check themselves in and out.

async function today(userId: number) {
  const [row] = await db.select().from(attendance).where(and(eq(attendance.userId, userId), eq(attendance.day, localDay())));
  return row ?? null;
}

payrollRouter.get("/attendance/me", async (req, res) => {
  res.json(await today(req.user!.id));
});

payrollRouter.post("/attendance/check-in", async (req, res) => {
  const rid = restaurantId(req);
  const user = req.user!;
  if (user.role === "owner") throw new HttpError(400, "Owners aren't on the attendance register");
  const existing = await today(user.id);
  if (existing?.checkInAt) throw new HttpError(409, "You've already checked in today");
  if (existing && existing.status !== "present") throw new HttpError(409, `You're marked ${existing.status} today. Ask your manager to change it.`);
  if (!existing) await assertRoom(rid, "payroll");
  const now = new Date();
  const [row] = await db
    .insert(attendance)
    .values({ restaurantId: rid, userId: user.id, day: localDay(), status: "present", checkInAt: now, markedBy: user.id })
    .onConflictDoUpdate({ target: [attendance.userId, attendance.day], set: { checkInAt: now } })
    .returning();
  res.status(201).json(row);
});

payrollRouter.post("/attendance/check-out", async (req, res) => {
  const existing = await today(req.user!.id);
  if (!existing?.checkInAt) throw new HttpError(409, "Check in first");
  if (existing.checkOutAt) throw new HttpError(409, "You've already checked out today");
  const [row] = await db.update(attendance).set({ checkOutAt: new Date() }).where(eq(attendance.id, existing.id)).returning();
  res.json(row);
});

// ---- Salaries ----

type DayCounts = { present: number; half: number; absent: number; leave: number };

/**
 * Salary for a month from its attendance.
 * Monthly pay: the full month, less one day's pay per absence and half a day's per half day.
 * Daily pay: a day's pay per day present and half per half day.
 */
function grossFor(payType: "monthly" | "daily", payRate: number, daysInMonth: number, n: DayCounts) {
  if (payType === "daily") return Math.round(payRate * (n.present + n.half / 2));
  return Math.max(0, Math.round(payRate - (payRate * (n.absent + n.half / 2)) / daysInMonth));
}

export async function salarySheet(rid: number, month: string) {
  const { days, from, to, end } = monthBounds(month);
  const staff = await staffList(rid);
  const marks = await db.select().from(attendance).where(and(eq(attendance.restaurantId, rid), between(attendance.day, from, to)));
  const paid = await db.select().from(salaryPayments).where(and(eq(salaryPayments.restaurantId, rid), eq(salaryPayments.month, month)));
  const current = localMonth();
  const elapsed = month < current ? days : month === current ? new Date().getDate() : 0;

  const rows = staff
    .filter((s) => s.isActive || marks.some((m) => m.userId === s.id) || paid.some((p) => p.userId === s.id))
    .map((s) => {
      const mine = marks.filter((m) => m.userId === s.id);
      const n: DayCounts = {
        present: mine.filter((m) => m.status === "present").length,
        half: mine.filter((m) => m.status === "half").length,
        absent: mine.filter((m) => m.status === "absent").length,
        leave: mine.filter((m) => m.status === "leave").length,
      };
      return {
        userId: s.id,
        name: s.name,
        role: s.role,
        isActive: s.isActive,
        payType: s.payType,
        payRate: s.payRate,
        ...n,
        unmarked: Math.max(0, elapsed - mine.filter((m) => m.day <= localDay()).length),
        gross: s.payType ? grossFor(s.payType, s.payRate, days, n) : 0,
        payment: paid.find((p) => p.userId === s.id) ?? null,
      };
    });

  // Nothing is owed for a month before someone's login existed, unless they were marked in it.
  const owed = rows.filter(
    (r) => !r.payment && (r.present + r.half + r.absent + r.leave > 0 || staff.find((s) => s.id === r.userId)!.createdAt < end),
  );
  return {
    month,
    daysInMonth: days,
    rows,
    totals: {
      paid: paid.reduce((sum, p) => sum + p.net, 0),
      pending: month > current ? 0 : owed.reduce((sum, r) => sum + r.gross, 0),
    },
  };
}

payrollRouter.get("/salaries", managers, async (req, res) => {
  const { month } = parse(z.object({ month: isoMonth }), req.query);
  res.json(await salarySheet(restaurantId(req), month));
});

payrollRouter.put("/salaries/pay-settings/:userId", managers, async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(z.object({ payType: z.enum(["monthly", "daily"]), payRate: z.number().int().min(1, "Enter the salary") }), req.body);
  const target = await staffMember(rid, idParam(req.params.userId));
  checkMayManage(req.user!.role, target.role);
  await db.update(users).set(body).where(eq(users.id, target.id));
  res.status(204).end();
});

const payInput = z.object({
  userId: z.number().int(),
  month: isoMonth,
  bonus: z.number().int().min(0).default(0),
  /** Advances and other deductions. */
  deduction: z.number().int().min(0).default(0),
  paymentMode: z.enum(["cash", "upi", "card", "bank"]),
  note: z.string().trim().nullish(),
});

const monthName = (month: string) => monthBounds(month).start.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/** Records a salary as paid and files the same amount as a "Salary" expense in the month it was earned. */
payrollRouter.post("/salaries/pay", managers, async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(payInput, req.body);
  if (body.month > localMonth()) throw new HttpError(400, "That month hasn't started yet");
  const target = await staffMember(rid, body.userId);
  checkMayManage(req.user!.role, target.role);
  if (!target.payType) throw new HttpError(400, `Set ${target.name}'s salary first`);
  await assertRoom(rid, "payroll");

  const row = (await salarySheet(rid, body.month)).rows.find((r) => r.userId === target.id);
  const counts: DayCounts = row ?? { present: 0, half: 0, absent: 0, leave: 0 };
  const gross = grossFor(target.payType, target.payRate, monthBounds(body.month).days, counts);
  const net = gross + body.bonus - body.deduction;
  if (net <= 0) throw new HttpError(400, "There is nothing to pay: the amount works out to zero or less");

  const payment = await db.transaction(async (tx) => {
    // One payment at a time per restaurant, so nobody is paid twice for a month.
    await tx.execute(sql`select pg_advisory_xact_lock(${rid})`);
    const [already] = await tx
      .select()
      .from(salaryPayments)
      .where(and(eq(salaryPayments.userId, target.id), eq(salaryPayments.month, body.month)));
    if (already) throw new HttpError(409, `${target.name}'s salary for ${monthName(body.month)} is already paid`);

    let [tag] = await tx
      .select()
      .from(expenseTags)
      .where(and(eq(expenseTags.restaurantId, rid), sql`lower(${expenseTags.name}) = 'salary'`));
    tag ??= (await tx.insert(expenseTags).values({ restaurantId: rid, name: "Salary", color: "#eda100" }).returning())[0];

    // Dated inside the salary month (its last day, or today if sooner) so that month's profit carries it.
    const end = monthBounds(body.month).to;
    const [expense] = await tx
      .insert(expenses)
      .values({
        restaurantId: rid,
        tagId: tag!.id,
        amount: net,
        spentOn: end < localDay() ? end : localDay(),
        vendor: target.name,
        note: `Salary for ${monthName(body.month)}`,
        paymentMode: body.paymentMode,
        createdBy: req.user!.id,
      })
      .returning();
    const [saved] = await tx
      .insert(salaryPayments)
      .values({
        restaurantId: rid,
        userId: target.id,
        month: body.month,
        payType: target.payType!,
        payRate: target.payRate,
        presentDays: counts.present,
        halfDays: counts.half,
        absentDays: counts.absent,
        leaveDays: counts.leave,
        gross,
        bonus: body.bonus,
        deduction: body.deduction,
        net,
        note: body.note,
        paymentMode: body.paymentMode,
        expenseId: expense!.id,
        paidBy: req.user!.id,
      })
      .returning();
    return saved!;
  });
  res.status(201).json(payment);
});

/** Undoes a salary payment made by mistake, together with its expense. */
payrollRouter.delete("/salaries/payments/:id", managers, async (req, res) => {
  const rid = restaurantId(req);
  const [payment] = await db
    .select()
    .from(salaryPayments)
    .where(and(eq(salaryPayments.id, idParam(req.params.id)), eq(salaryPayments.restaurantId, rid)));
  if (!payment) throw notFound("Salary payment");
  checkMayManage(req.user!.role, (await staffMember(rid, payment.userId)).role);
  await db.transaction(async (tx) => {
    await tx.delete(salaryPayments).where(eq(salaryPayments.id, payment.id));
    if (payment.expenseId) await tx.delete(expenses).where(eq(expenses.id, payment.expenseId));
  });
  res.status(204).end();
});

// ---- Profit by month ----

/** Sales, expenses and profit for each of the last `months` months, newest first. */
payrollRouter.get("/reports/monthly", managers, async (req, res) => {
  const rid = restaurantId(req);
  const q = parse(z.object({ months: z.coerce.number().int().min(1).max(24).default(6), end: isoMonth.optional() }), req.query);
  const [y, m] = (q.end ?? localMonth()).split("-").map(Number) as [number, number];

  const result = [];
  for (let back = 0; back < q.months; back++) {
    const month = localMonth(new Date(y, m - 1 - back, 1));
    const { from, to, start, end } = monthBounds(month);
    const [sales] = await db
      .select({ orders: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${orders.total}), 0)::int` })
      .from(orders)
      .where(and(eq(orders.restaurantId, rid), ne(orders.status, "cancelled"), gte(orders.createdAt, start), lt(orders.createdAt, end)));
    const monthExpenses = await db
      .select({ id: expenses.id, amount: expenses.amount })
      .from(expenses)
      .where(and(eq(expenses.restaurantId, rid), between(expenses.spentOn, from, to)));
    const ids = monthExpenses.map((e) => e.id);
    const salaryRows = ids.length
      ? await db.select({ net: salaryPayments.net }).from(salaryPayments).where(inArray(salaryPayments.expenseId, ids))
      : [];
    const sheet = await salarySheet(rid, month);
    const spent = monthExpenses.reduce((s, e) => s + e.amount, 0);
    const profit = (sales?.total ?? 0) - spent;
    const pending = sheet.totals.pending;
    result.push({
      month,
      orders: sales?.orders ?? 0,
      sales: sales?.total ?? 0,
      expenses: spent,
      salariesPaid: salaryRows.reduce((s, p) => s + p.net, 0),
      salariesPending: pending,
      profit,
      profitAfterPending: profit - pending,
    });
  }
  res.json(result);
});
