ALTER TABLE "menu_items" ADD COLUMN "code" integer;--> statement-breakpoint
UPDATE "menu_items" AS m SET "code" = numbered.n FROM (SELECT "id", row_number() OVER (PARTITION BY "restaurant_id" ORDER BY "category_id" NULLS LAST, "name", "id") AS n FROM "menu_items") AS numbered WHERE m."id" = numbered."id";--> statement-breakpoint
CREATE UNIQUE INDEX "menu_items_restaurant_code_idx" ON "menu_items" USING btree ("restaurant_id","code");
