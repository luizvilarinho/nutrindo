CREATE TYPE "public"."plan_change_method" AS ENUM('card', 'pix');--> statement-breakpoint
ALTER TABLE "plan_changes" DROP COLUMN "mp_preference_id";--> statement-breakpoint
ALTER TABLE "plan_changes" DROP COLUMN "init_point";--> statement-breakpoint
ALTER TABLE "subscriptions" DROP COLUMN "init_point";