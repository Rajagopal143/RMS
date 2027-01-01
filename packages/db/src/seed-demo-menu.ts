/**
 * Adds the demo menu (4 categories, 9 dishes) to one existing restaurant, "Demo" by default.
 *
 *   pnpm --filter @workspace/db db:seed-demo-menu ["Restaurant name" | restaurant id]
 *
 * Safe to run again: a category or dish that is already there, by name, is left exactly as it is,
 * so prices and names edited on the Menu page are kept. Nothing is deleted, and no other restaurant is read or changed.
 */
import { eq, sql } from "drizzle-orm";
import { client, db } from "./index.js";
import { categories, menuItems, restaurants } from "./schema.js";

const CATEGORIES = [
  { name: "Biryani", color: "#eda100" },
  { name: "Starters", color: "#e34948" },
  { name: "Fried Rice", color: "#1baf7a" },
  { name: "Main Course / Bread", color: "#2a78d6" },
] as const;

/** Prices in rupees; stored in paise. */
const DISHES: { name: string; rupees: number; category: (typeof CATEGORIES)[number]["name"]; isVeg?: boolean }[] = [
  { name: "Hyderabadi Chicken Biryani", rupees: 170, category: "Biryani" },
  { name: "Chicken Lollipop", rupees: 150, category: "Starters" },
  { name: "Chicken Fried Rice", rupees: 130, category: "Fried Rice" },
  { name: "Chilli Chicken", rupees: 150, category: "Starters" },
  { name: "Chicken 65", rupees: 150, category: "Starters" },
  { name: "Parotta", rupees: 60, category: "Main Course / Bread", isVeg: true },
  { name: "Pepper Chicken", rupees: 150, category: "Main Course / Bread" },
  { name: "Mutton Biryani", rupees: 280, category: "Biryani" },
  { name: "Ambur Chicken Biryani", rupees: 150, category: "Biryani" },
];

const key = (name: string) => name.trim().toLowerCase();

async function findRestaurant(target: string) {
  const all = await db.select({ id: restaurants.id, name: restaurants.name }).from(restaurants);
  const matches = /^\d+$/.test(target) ? all.filter((r) => r.id === Number(target)) : all.filter((r) => key(r.name) === key(target));
  if (matches.length === 1) return matches[0]!;
  const list = all.map((r) => `  ${r.id}  ${r.name}`).join("\n");
  throw new Error(`${matches.length ? "More than one restaurant is" : "No restaurant is"} called "${target}". Pass an id instead:\n${list}`);
}

async function addDemoMenu(target: string) {
  const restaurant = await findRestaurant(target);
  const rid = restaurant.id;

  const added = await db.transaction(async (tx) => {
    // Two runs at once must not both see an empty menu.
    await tx.execute(sql`select pg_advisory_xact_lock(${rid})`);

    const existing = await tx.select().from(categories).where(eq(categories.restaurantId, rid));
    const categoryIds = new Map(existing.map((c) => [key(c.name), c.id]));
    const newCategories = CATEGORIES.filter((c) => !categoryIds.has(key(c.name)));
    if (newCategories.length) {
      const last = Math.max(0, ...existing.map((c) => c.sortOrder));
      const rows = await tx
        .insert(categories)
        .values(newCategories.map((c, i) => ({ ...c, restaurantId: rid, sortOrder: last + i + 1 })))
        .returning();
      for (const c of rows) categoryIds.set(key(c.name), c.id);
    }

    const onMenu = new Set((await tx.select({ name: menuItems.name }).from(menuItems).where(eq(menuItems.restaurantId, rid))).map((m) => key(m.name)));
    const newDishes = DISHES.filter((d) => !onMenu.has(key(d.name)));
    if (newDishes.length) {
      await tx.insert(menuItems).values(
        newDishes.map((d) => ({
          restaurantId: rid,
          categoryId: categoryIds.get(key(d.category))!,
          name: d.name,
          price: d.rupees * 100,
          isVeg: d.isVeg ?? false,
        })),
      );
    }
    return { categories: newCategories.length, dishes: newDishes.length };
  });

  console.log(
    `${restaurant.name} (id ${rid}): added ${added.categories} categories and ${added.dishes} dishes; ` +
      `${CATEGORIES.length - added.categories} categories and ${DISHES.length - added.dishes} dishes were already there.`,
  );
}

try {
  await addDemoMenu(process.argv[2] ?? "Demo");
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
