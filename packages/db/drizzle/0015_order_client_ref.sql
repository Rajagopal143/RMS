ALTER TABLE "orders" ADD COLUMN "client_ref" text;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_client_ref_idx" ON "orders" USING btree ("restaurant_id","client_ref");