CREATE TYPE "public"."plan_change_status" AS ENUM('pending', 'applied', 'canceled');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('pending', 'active', 'canceled');--> statement-breakpoint
CREATE TABLE "plan_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nutritionist_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"from_plan_id" text NOT NULL,
	"to_plan_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"cycle_end" timestamp with time zone NOT NULL,
	"status" "plan_change_status" NOT NULL,
	"mp_preference_id" text NOT NULL,
	"init_point" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"mp_payment_id" text,
	"applied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_changes_mp_payment_id_unique" UNIQUE("mp_payment_id")
);
--> statement-breakpoint
ALTER TABLE "plan_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nutritionist_id" uuid NOT NULL,
	"plan_id" text NOT NULL,
	"scheduled_plan_id" text,
	"scheduled_from" timestamp with time zone,
	"status" "subscription_status" NOT NULL,
	"mp_preapproval_id" text NOT NULL,
	"init_point" text NOT NULL,
	"next_payment_date" timestamp with time zone,
	"overdue_since" timestamp with time zone,
	"paid_until" timestamp with time zone,
	"canceled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_mp_preapproval_id_unique" UNIQUE("mp_preapproval_id")
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plan_changes" ADD CONSTRAINT "plan_changes_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_changes" ADD CONSTRAINT "plan_changes_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_changes_nutritionist_idx" ON "plan_changes" USING btree ("nutritionist_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_nutritionist_open_key" ON "subscriptions" USING btree ("nutritionist_id") WHERE "subscriptions"."status" in ('pending','active');--> statement-breakpoint
CREATE INDEX "subscriptions_nutritionist_idx" ON "subscriptions" USING btree ("nutritionist_id","status");--> statement-breakpoint
CREATE INDEX "subscriptions_overdue_idx" ON "subscriptions" USING btree ("overdue_since") WHERE "subscriptions"."overdue_since" is not null;