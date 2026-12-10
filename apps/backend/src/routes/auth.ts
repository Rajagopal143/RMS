import { Router } from "express";
import bcrypt from "bcryptjs";
import { eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db, restaurants, users } from "@workspace/db";
import { assertRestaurantAccess, ownerShopIds, requireAuth, signToken } from "../lib/auth.js";
import { HttpError, parse } from "../lib/http.js";

export const authRouter = Router();

/** `active` is the shop the session is working in (an owner with several shops may be in another one). */
async function sessionUser(userId: number, active?: number | null) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new HttpError(401, "Account not found");
  const restaurantId = active ?? user.restaurantId;
  const restaurant = restaurantId ? ((await db.select().from(restaurants).where(eq(restaurants.id, restaurantId)))[0] ?? null) : null;
  // Owners see every shop they run, for the switcher.
  const ids = user.role === "owner" ? await ownerShopIds(user.id, user.restaurantId) : [];
  const shops =
    ids.length > 1
      ? (await db.select({ id: restaurants.id, name: restaurants.name }).from(restaurants).where(inArray(restaurants.id, ids))).sort(
          (a, b) => ids.indexOf(a.id) - ids.indexOf(b.id),
        )
      : [];
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    username: user.username,
    role: user.role,
    restaurantId,
    categoryIds: user.categoryIds,
    restaurant,
    shops,
  };
}

authRouter.post("/login", async (req, res) => {
  // "email" holds whatever they sign in with: a username or an email address.
  const body = parse(z.object({ email: z.string().trim().toLowerCase().min(1, "Enter your username"), password: z.string() }), req.body);
  const [user] = await db.select().from(users).where(or(eq(users.username, body.email), eq(users.email, body.email)));
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    throw new HttpError(401, "Username or password is incorrect");
  }
  if (!user.isActive) throw new HttpError(403, "Your account is disabled. Ask your manager.");
  if (user.role === "owner") {
    // An owner of several shops starts in their own; if that one is closed or lapsed, in the first that's open.
    let firstError: unknown = null;
    for (const shop of await ownerShopIds(user.id, user.restaurantId)) {
      try {
        await assertRestaurantAccess(shop);
        res.json({ token: signToken(user.id, shop === user.restaurantId ? null : shop), user: await sessionUser(user.id, shop) });
        return;
      } catch (e) {
        firstError ??= e;
      }
    }
    if (firstError) throw firstError;
  }
  if (user.restaurantId) await assertRestaurantAccess(user.restaurantId);
  res.json({ token: signToken(user.id), user: await sessionUser(user.id) });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = req.user!;
  if (user.restaurantId) await assertRestaurantAccess(user.restaurantId);
  res.json(await sessionUser(user.id, user.restaurantId));
});

/** An owner moves to another of their shops. The new sign-in token remembers it, on this device only. */
authRouter.post("/switch", requireAuth, async (req, res) => {
  const user = req.user!;
  if (user.role !== "owner") throw new HttpError(403, "Only owners switch between shops");
  const { restaurantId } = parse(z.object({ restaurantId: z.number().int() }), req.body);
  const [own] = await db.select({ restaurantId: users.restaurantId }).from(users).where(eq(users.id, user.id));
  if (!(await ownerShopIds(user.id, own?.restaurantId ?? null)).includes(restaurantId)) throw new HttpError(403, "That isn't one of your shops");
  await assertRestaurantAccess(restaurantId);
  res.json({ token: signToken(user.id, restaurantId === own?.restaurantId ? null : restaurantId), user: await sessionUser(user.id, restaurantId) });
});
