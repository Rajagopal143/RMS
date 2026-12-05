import { Router } from "express";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";
import { assistantLogs, db, users, voiceSessions } from "@workspace/db";
import { requireRole, restaurantId } from "../lib/auth.js";
import { idParam, parse } from "../lib/http.js";
import { monthRange, usageTotals } from "../lib/voice.js";

/**
 * The voice assistant's records. The conversation itself goes through the relay in lib/voice.ts;
 * the app carries out each action through this API with the signed-in user's own permissions.
 */
export const assistantRouter = Router();

/** Only whoever runs the restaurant may use the assistant. */
const talkers = requireRole("owner", "manager");

/** One row for each change the assistant makes, written before it is carried out. */
assistantRouter.post("/assistant/actions", talkers, async (req, res) => {
  const body = parse(z.object({ action: z.string().min(1).max(60), summary: z.string().max(500).nullish() }), req.body);
  const [row] = await db
    .insert(assistantLogs)
    .values({ ...body, restaurantId: restaurantId(req), userId: req.user!.id })
    .returning({ id: assistantLogs.id });
  res.status(201).json(row);
});

assistantRouter.post("/assistant/actions/:id/failed", talkers, async (req, res) => {
  await db
    .update(assistantLogs)
    .set({ ok: false })
    .where(and(eq(assistantLogs.id, idParam(req.params.id)), eq(assistantLogs.restaurantId, restaurantId(req))));
  res.status(204).end();
});

assistantRouter.get("/assistant/actions", talkers, async (req, res) => {
  const rows = await db
    .select({ log: assistantLogs, by: users.name })
    .from(assistantLogs)
    .leftJoin(users, eq(users.id, assistantLogs.userId))
    .where(eq(assistantLogs.restaurantId, restaurantId(req)))
    .orderBy(desc(assistantLogs.createdAt))
    .limit(50);
  res.json(rows.map((r) => ({ ...r.log, by: r.by })));
});

/**
 * What the restaurant has used in a month and what it is charged. Google's cost and the margin are
 * the platform owner's business. Outside /assistant so the bill stays visible if voice is switched off.
 */
assistantRouter.get("/voice-usage", talkers, async (req, res) => {
  const { month } = parse(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }), req.query);
  const { start, end } = monthRange(month);
  const [row] = await db
    .select(usageTotals)
    .from(voiceSessions)
    .where(and(eq(voiceSessions.restaurantId, restaurantId(req)), gte(voiceSessions.startedAt, start), lt(voiceSessions.startedAt, end)));
  res.json({ month, sessions: row!.sessions, seconds: row!.seconds, chargePaise: Math.round(row!.chargePaise) });
});
