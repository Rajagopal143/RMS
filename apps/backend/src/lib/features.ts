import type { RequestHandler } from "express";
import { and, count, eq, ne, sql } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  assistantLogs,
  attendance,
  categories,
  db,
  diningTables,
  expenses,
  expenseTags,
  menuItems,
  orderItems,
  orders,
  printers,
  restaurantFeatures,
  salaryPayments,
  users,
} from "@workspace/db";
import { FEATURES, featureInfo, type FeatureKey, type FeatureState } from "@workspace/shared/features";
import { restaurantId } from "./auth.js";
import { HttpError } from "./http.js";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

interface Counter {
  name: string;
  count: (rid: number) => Promise<number>;
}

function counter(name: string, table: PgTable & { restaurantId: AnyPgColumn }): Counter {
  return {
    name,
    count: async (rid) => {
      const [row] = await db.select({ n: count() }).from(table as PgTable).where(eq(table.restaurantId, rid));
      return row?.n ?? 0;
    },
  };
}

/** The database rows each feature owns. Reports have none: they read other features' data. */
const ROWS: Record<FeatureKey, Counter[]> = {
  billing: [counter("orders", orders), counter("order items", orderItems)],
  tables: [counter("tables", diningTables)],
  menu: [counter("categories", categories), counter("foods", menuItems)],
  expenses: [counter("expenses", expenses), counter("expense tags", expenseTags)],
  payroll: [counter("attendance days", attendance), counter("salary payments", salaryPayments)],
  staff: [
    {
      name: "staff logins",
      count: async (rid) => {
        const [row] = await db.select({ n: count() }).from(users).where(and(eq(users.restaurantId, rid), ne(users.role, "owner")));
        return row?.n ?? 0;
      },
    },
  ],
  printers: [counter("printers", printers)],
  reports: [],
  assistant: [counter("voice actions", assistantLogs)],
};

export async function usage(rid: number, feature: FeatureKey) {
  const tables = await Promise.all(ROWS[feature].map(async (t) => ({ name: t.name, rows: await t.count(rid) })));
  return { tables, rows: tables.reduce((s, t) => s + t.rows, 0) };
}

const settings = (rid: number) => db.select().from(restaurantFeatures).where(eq(restaurantFeatures.restaurantId, rid));

/** Which features are on for a restaurant. A feature with no saved setting is on. */
export async function enabledFeatures(rid: number): Promise<Record<FeatureKey, boolean>> {
  const rows = await settings(rid);
  return Object.fromEntries(FEATURES.map((f) => [f.key, rows.find((r) => r.feature === f.key)?.enabled ?? true])) as Record<FeatureKey, boolean>;
}

/** Everything the platform owner sees for one restaurant. */
export async function featureStates(rid: number) {
  const rows = await settings(rid);
  return Promise.all(
    FEATURES.map(async (f) => {
      const saved = rows.find((r) => r.feature === f.key);
      return {
        key: f.key,
        enabled: saved?.enabled ?? true,
        rowLimit: saved?.rowLimit ?? null,
        lastResetAt: saved?.lastResetAt?.toISOString() ?? null,
        lastResetRows: saved?.lastResetRows ?? null,
        ...(await usage(rid, f.key)),
      } satisfies FeatureState;
    }),
  );
}

/** Throws if adding `adding` rows would take a feature past the platform owner's limit. */
export async function assertRoom(rid: number, feature: FeatureKey, adding = 1): Promise<void> {
  const [saved] = await db
    .select()
    .from(restaurantFeatures)
    .where(and(eq(restaurantFeatures.restaurantId, rid), eq(restaurantFeatures.feature, feature)));
  if (saved?.rowLimit == null) return;
  const { rows } = await usage(rid, feature);
  if (rows + adding > saved.rowLimit) {
    throw new HttpError(
      402,
      `${featureInfo(feature).label} has reached its data limit (${rows} of ${saved.rowLimit} rows used). Ask the platform owner to raise the limit or reset the data.`,
    );
  }
}

/** Which feature a restaurant API path belongs to. Paths not listed are always available. */
const GATES: [RegExp, FeatureKey][] = [
  [/^\/(orders|kitchen|packing)(\/|$)/, "billing"],
  [/^\/tables(\/|$)/, "tables"],
  [/^\/(menu-items|categories)(\/|$)/, "menu"],
  [/^\/(expenses|expense-tags)(\/|$)/, "expenses"],
  [/^\/(attendance|salaries)(\/|$)/, "payroll"],
  [/^\/staff(\/|$)/, "staff"],
  [/^\/printers(\/|$)/, "printers"],
  [/^\/reports(\/|$)/, "reports"],
  [/^\/assistant(\/|$)/, "assistant"],
];

/** Refuses requests for features the platform owner has switched off. Runs after requireRestaurant. */
export const featureGate: RequestHandler = async (req, _res, next) => {
  const gate = GATES.find(([path]) => path.test(req.path));
  if (gate && !(await enabledFeatures(restaurantId(req)))[gate[1]]) {
    throw new HttpError(403, `${featureInfo(gate[1]).label} is switched off for this restaurant. Contact support.`);
  }
  next();
};

const RESET: Record<FeatureKey, (tx: Tx, rid: number) => Promise<unknown>> = {
  // Order items go with their orders.
  billing: (tx, rid) => tx.delete(orders).where(eq(orders.restaurantId, rid)),
  tables: (tx, rid) => tx.delete(diningTables).where(eq(diningTables.restaurantId, rid)),
  menu: async (tx, rid) => {
    await tx.delete(menuItems).where(eq(menuItems.restaurantId, rid));
    await tx.delete(categories).where(eq(categories.restaurantId, rid));
    // Cooks and kitchen printers keep no pointers to categories that are gone.
    await tx.update(users).set({ categoryIds: sql`'{}'::integer[]` }).where(eq(users.restaurantId, rid));
    await tx.update(printers).set({ categoryIds: sql`'{}'::integer[]` }).where(eq(printers.restaurantId, rid));
  },
  expenses: async (tx, rid) => {
    await tx.delete(expenses).where(eq(expenses.restaurantId, rid));
    await tx.delete(expenseTags).where(eq(expenseTags.restaurantId, rid));
  },
  payroll: async (tx, rid) => {
    await tx.delete(attendance).where(eq(attendance.restaurantId, rid));
    await tx.delete(salaryPayments).where(eq(salaryPayments.restaurantId, rid));
  },
  staff: (tx, rid) => tx.delete(users).where(and(eq(users.restaurantId, rid), ne(users.role, "owner"))),
  printers: (tx, rid) => tx.delete(printers).where(eq(printers.restaurantId, rid)),
  reports: async () => undefined,
  assistant: (tx, rid) => tx.delete(assistantLogs).where(eq(assistantLogs.restaurantId, rid)),
};

/** Deletes all of one feature's data for one restaurant. Returns how many of its rows there were. */
export async function resetFeature(rid: number, feature: FeatureKey): Promise<number> {
  const { rows } = await usage(rid, feature);
  const stamp = { lastResetAt: new Date(), lastResetRows: rows };
  await db.transaction(async (tx) => {
    await RESET[feature](tx, rid);
    await tx
      .insert(restaurantFeatures)
      .values({ restaurantId: rid, feature, ...stamp })
      .onConflictDoUpdate({ target: [restaurantFeatures.restaurantId, restaurantFeatures.feature], set: stamp });
  });
  return rows;
}
