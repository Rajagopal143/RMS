/**
 * Push notifications to staff phones. This is how an iPhone vibrates: web pages can't, but a push
 * to the app on its Home Screen arrives like any other app's, even with the screen locked.
 */
import { Router } from "express";
import { and, eq, inArray } from "drizzle-orm";
import webpush from "web-push";
import { z } from "zod";
import { db, pushKeys, pushSubscriptions, users } from "@workspace/db";
import { restaurantId, type Role } from "./auth.js";
import { parse } from "./http.js";

const SUBJECT = process.env.PUSH_SUBJECT || "https://github.com/Rajagopal143/RMS";

/** The server's signing keys, made once and kept in the database. */
async function keys() {
  await db.insert(pushKeys).values({ id: 1, ...webpush.generateVAPIDKeys() }).onConflictDoNothing();
  return (await db.select().from(pushKeys).where(eq(pushKeys.id, 1)))[0]!;
}

/** Only the browsers' own push services: the server makes a request to whatever address is saved. */
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const endpoint = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && PUSH_HOSTS.some((host) => host.test(url.hostname));
}, "That isn't a push service address");

export const pushRouter = Router();

pushRouter.get("/push/key", async (_req, res) => {
  res.json({ publicKey: (await keys()).publicKey });
});

pushRouter.post("/push/subscribe", async (req, res) => {
  const body = parse(z.object({ endpoint, keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }) }), req.body);
  const values = { userId: req.user!.id, restaurantId: restaurantId(req), endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth };
  // A shared phone moves to whoever signed in last.
  await db.insert(pushSubscriptions).values(values).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
  res.status(204).end();
});

pushRouter.delete("/push/subscribe", async (req, res) => {
  const body = parse(z.object({ endpoint: z.string().min(1) }), req.body);
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, body.endpoint), eq(pushSubscriptions.userId, req.user!.id)));
  res.status(204).end();
});

/**
 * Sends to a restaurant's staff of the given roles; cooks only for their own food categories.
 * Never throws and isn't awaited: an order must not fail because a phone couldn't be reached.
 */
export async function notifyStaff(rid: number, to: { roles: Role[]; categoryIds?: number[] }, message: { title: string; body: string }) {
  try {
    const rows = await db
      .select({ sub: pushSubscriptions, role: users.role, categoryIds: users.categoryIds })
      .from(pushSubscriptions)
      .innerJoin(users, eq(users.id, pushSubscriptions.userId))
      .where(and(eq(pushSubscriptions.restaurantId, rid), eq(users.isActive, true), inArray(users.role, to.roles)));
    const wanted = rows.filter((r) => r.role !== "cook" || r.categoryIds.some((id) => to.categoryIds?.includes(id)));
    if (wanted.length === 0) return;
    const { publicKey, privateKey } = await keys();
    await Promise.all(
      wanted.map(async ({ sub }) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({ ...message, tag: message.title }),
            { vapidDetails: { subject: SUBJECT, publicKey, privateKey }, TTL: 600, urgency: "high", timeout: 10_000 },
          );
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // The phone unsubscribed or reinstalled: forget it.
          if (status === 404 || status === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
          else console.error("Push failed", status ?? (err as Error).message);
        }
      }),
    );
  } catch (err) {
    console.error("Couldn't send notifications", err);
  }
}
