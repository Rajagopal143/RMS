ALTER TABLE "order_items" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
-- Foods already ordered take their bill's time, the closest thing there is.
UPDATE "order_items" SET "created_at" = "orders"."created_at" FROM "orders" WHERE "orders"."id" = "order_items"."order_id";
