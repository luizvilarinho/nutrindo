CREATE TYPE "public"."app_area" AS ENUM('nutritionist', 'patient');--> statement-breakpoint
CREATE TYPE "public"."checkin_status" AS ENUM('followed', 'partial', 'missed');--> statement-breakpoint
CREATE TYPE "public"."consent_kind" AS ENUM('lgpd', 'tcle');--> statement-breakpoint
CREATE TYPE "public"."goal_source" AS ENUM('manual', 'formula');--> statement-breakpoint
CREATE TYPE "public"."invite_channel" AS ENUM('email', 'link');--> statement-breakpoint
CREATE TYPE "public"."invite_status" AS ENUM('pending', 'accepted', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."measure_source" AS ENUM('pof', 'nutritionist');--> statement-breakpoint
CREATE TYPE "public"."plan_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."sex" AS ENUM('F', 'M');--> statement-breakpoint
CREATE TYPE "public"."template_kind" AS ENUM('plan', 'meal');--> statement-breakpoint
CREATE TABLE "anamneses" (
	"patient_id" uuid PRIMARY KEY NOT NULL,
	"objectives" text DEFAULT '' NOT NULL,
	"routine" text DEFAULT '' NOT NULL,
	"physical_activity" text DEFAULT '' NOT NULL,
	"preferences" text DEFAULT '' NOT NULL,
	"aversions" text DEFAULT '' NOT NULL,
	"restrictions" text DEFAULT '' NOT NULL,
	"professional_notes" text DEFAULT '' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "anamneses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"date" date NOT NULL,
	"weight_kg" numeric(5, 2) NOT NULL,
	"height_m" numeric(3, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"actor_user_id" uuid,
	"actor_area" "app_area",
	"action" text NOT NULL,
	"resource_type" text,
	"resource_id" text,
	"patient_id" uuid,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "check_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"meal_id" text NOT NULL,
	"meal_name" text NOT NULL,
	"date" date NOT NULL,
	"status" "checkin_status" NOT NULL,
	"note" varchar(280) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "check_ins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"patient_id" uuid,
	"kind" "consent_kind" NOT NULL,
	"terms_version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "household_measures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"food_id" uuid NOT NULL,
	"owner_id" uuid,
	"label" text NOT NULL,
	"plural" text NOT NULL,
	"grams" numeric(7, 2) NOT NULL,
	"source" "measure_source" NOT NULL,
	"reviewed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "household_measures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"nutritionist_id" uuid NOT NULL,
	"token" text NOT NULL,
	"channel" "invite_channel" NOT NULL,
	"status" "invite_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invites_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "nutritionists" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"crn_region" smallint,
	"crn_number" text,
	"contact_phone" text,
	"inactivity_days" smallint DEFAULT 3 NOT NULL,
	"show_numbers_by_default" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nutritionists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "patient_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"kcal" numeric(6, 1) NOT NULL,
	"protein_g" numeric(6, 1),
	"carbs_g" numeric(6, 1),
	"fat_g" numeric(6, 1),
	"fiber_g" numeric(6, 1),
	"macro_input_mode" text DEFAULT 'g' NOT NULL,
	"macro_pct" jsonb,
	"reference_weight_kg" numeric(5, 2),
	"source" "goal_source" NOT NULL,
	"formula" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "patient_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nutritionist_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"total_rows" integer NOT NULL,
	"accepted_rows" integer NOT NULL,
	"rejected_rows" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_imports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "patients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nutritionist_id" uuid NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"birth_date" date,
	"sex" "sex",
	"objective" text DEFAULT '' NOT NULL,
	"remote_care" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"hide_numbers" boolean,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan_reads" (
	"plan_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"first_opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_reads_plan_id_patient_id_pk" PRIMARY KEY("plan_id","patient_id")
);
--> statement-breakpoint
ALTER TABLE "plan_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"nutritionist_id" uuid NOT NULL,
	"title" text NOT NULL,
	"status" "plan_status" DEFAULT 'draft' NOT NULL,
	"goal" jsonb,
	"content" jsonb NOT NULL,
	"based_on" jsonb,
	"revision" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nutritionist_id" uuid NOT NULL,
	"kind" "template_kind" NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "foods" ADD COLUMN "friendly_name" text;--> statement-breakpoint
ALTER TABLE "foods" ADD COLUMN "friendly_plural" text;--> statement-breakpoint
ALTER TABLE "foods" ADD COLUMN "reference_grams" numeric(7, 2);--> statement-breakpoint
ALTER TABLE "foods" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "foods" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "default_area" "app_area";--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "anamneses" ADD CONSTRAINT "anamneses_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anamneses" ADD CONSTRAINT "anamneses_updated_by_profiles_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_measures" ADD CONSTRAINT "household_measures_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_measures" ADD CONSTRAINT "household_measures_owner_id_nutritionists_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_accepted_by_profiles_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutritionists" ADD CONSTRAINT "nutritionists_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_goals" ADD CONSTRAINT "patient_goals_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_imports" ADD CONSTRAINT "patient_imports_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_reads" ADD CONSTRAINT "plan_reads_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_reads" ADD CONSTRAINT "plan_reads_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessments_patient_date_idx" ON "assessments" USING btree ("patient_id","date");--> statement-breakpoint
CREATE INDEX "audit_events_patient_created_idx" ON "audit_events" USING btree ("patient_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_actor_created_idx" ON "audit_events" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "check_ins_patient_date_meal_key" ON "check_ins" USING btree ("patient_id","date","meal_id");--> statement-breakpoint
CREATE INDEX "check_ins_patient_date_idx" ON "check_ins" USING btree ("patient_id","date");--> statement-breakpoint
CREATE INDEX "consents_user_kind_idx" ON "consents" USING btree ("user_id","kind");--> statement-breakpoint
CREATE INDEX "consents_patient_kind_idx" ON "consents" USING btree ("patient_id","kind");--> statement-breakpoint
CREATE INDEX "household_measures_food_idx" ON "household_measures" USING btree ("food_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invites_patient_pending_key" ON "invites" USING btree ("patient_id") WHERE "invites"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "patient_goals_patient_created_idx" ON "patient_goals" USING btree ("patient_id","created_at");--> statement-breakpoint
CREATE INDEX "patients_nutritionist_active_name_idx" ON "patients" USING btree ("nutritionist_id","active","name");--> statement-breakpoint
CREATE UNIQUE INDEX "patients_nutritionist_email_key" ON "patients" USING btree ("nutritionist_id","email") WHERE "patients"."email" is not null;--> statement-breakpoint
CREATE INDEX "patients_user_id_idx" ON "patients" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_patient_published_key" ON "plans" USING btree ("patient_id") WHERE "plans"."status" = 'published';--> statement-breakpoint
CREATE INDEX "plans_patient_status_idx" ON "plans" USING btree ("patient_id","status");--> statement-breakpoint
CREATE INDEX "templates_nutritionist_kind_name_idx" ON "templates" USING btree ("nutritionist_id","kind","name");--> statement-breakpoint
ALTER TABLE "foods" ADD CONSTRAINT "foods_owner_id_nutritionists_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;