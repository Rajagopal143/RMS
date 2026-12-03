import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { assistantLogs, db, users } from "@workspace/db";
import { requireRole, restaurantId } from "../lib/auth.js";
import { assertRoom } from "../lib/features.js";
import { HttpError, idParam, parse } from "../lib/http.js";

/**
 * Voice assistant. The Gemini API key stays here: the app gets a short-lived token and talks to
 * Gemini itself, carrying out each action through this API with the signed-in user's own permissions.
 */
export const assistantRouter = Router();

/** Only whoever runs the restaurant may use the assistant. */
const talkers = requireRole("owner", "manager");

/** Newest first. The first one the API key can use wins, unless GEMINI_LIVE_MODEL names one. */
const LIVE_MODELS = ["gemini-4-live", "gemini-3.8-live", "gemini-3.1-flash-live-preview"];
let foundModel: string | null = null;

async function liveModel(ai: GoogleGenAI): Promise<string> {
  if (process.env.GEMINI_LIVE_MODEL) return process.env.GEMINI_LIVE_MODEL;
  if (foundModel) return foundModel;
  const available = new Set<string>();
  for await (const model of await ai.models.list()) {
    if (model.name) available.add(model.name.replace(/^models\//, ""));
  }
  const match = LIVE_MODELS.find((m) => available.has(m));
  if (!match) throw new HttpError(502, "This Gemini API key has no live voice model. Set GEMINI_LIVE_MODEL on the server.");
  return (foundModel = match);
}

assistantRouter.post("/assistant/session", talkers, async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpError(503, "The voice assistant isn't set up yet: add GEMINI_API_KEY on the server.");
  await assertRoom(restaurantId(req), "assistant");
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
  try {
    const model = await liveModel(ai);
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
        expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
      },
    });
    res.json({ token: token.name, model });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.error("Gemini session failed", err);
    throw new HttpError(502, "Couldn't reach Gemini. Check the server's GEMINI_API_KEY and its internet connection.");
  }
});

/**
 * One row for each change the assistant makes, written before it is carried out so that a full
 * voice limit stops the change.
 */
assistantRouter.post("/assistant/actions", talkers, async (req, res) => {
  const rid = restaurantId(req);
  const body = parse(z.object({ action: z.string().min(1).max(60), summary: z.string().max(500).nullish() }), req.body);
  await assertRoom(rid, "assistant");
  const [row] = await db.insert(assistantLogs).values({ ...body, restaurantId: rid, userId: req.user!.id }).returning({ id: assistantLogs.id });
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
