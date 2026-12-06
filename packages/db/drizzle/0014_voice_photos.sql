ALTER TABLE "voice_pricing" ADD COLUMN "image_in_usd" double precision DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "voice_sessions" ADD COLUMN "image_in_tokens" integer DEFAULT 0 NOT NULL;