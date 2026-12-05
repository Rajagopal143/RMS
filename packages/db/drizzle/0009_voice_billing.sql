CREATE TABLE "voice_pricing" (
	"id" integer PRIMARY KEY NOT NULL,
	"margin_percent" double precision NOT NULL,
	"usd_inr" double precision NOT NULL,
	"text_in_usd" double precision NOT NULL,
	"audio_in_usd" double precision NOT NULL,
	"text_out_usd" double precision NOT NULL,
	"audio_out_usd" double precision NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voice_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"restaurant_id" integer NOT NULL,
	"user_id" integer,
	"model" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"seconds" integer DEFAULT 0 NOT NULL,
	"turns" integer DEFAULT 0 NOT NULL,
	"text_in_tokens" integer DEFAULT 0 NOT NULL,
	"audio_in_tokens" integer DEFAULT 0 NOT NULL,
	"text_out_tokens" integer DEFAULT 0 NOT NULL,
	"audio_out_tokens" integer DEFAULT 0 NOT NULL,
	"thought_tokens" integer DEFAULT 0 NOT NULL,
	"cost_micro_usd" bigint DEFAULT 0 NOT NULL,
	"usd_inr" double precision NOT NULL,
	"margin_percent" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "voice_sessions" ADD CONSTRAINT "voice_sessions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_sessions" ADD CONSTRAINT "voice_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voice_sessions_restaurant_idx" ON "voice_sessions" USING btree ("restaurant_id","started_at");--> statement-breakpoint
ALTER TABLE "restaurant_features" DROP COLUMN "row_limit";