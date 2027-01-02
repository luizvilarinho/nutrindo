CREATE TYPE "public"."care_package_kind" AS ENUM('single', 'package');--> statement-breakpoint
CREATE TYPE "public"."care_payment_kind" AS ENUM('payment', 'refund');--> statement-breakpoint
CREATE TYPE "public"."care_payment_method" AS ENUM('pix', 'cash', 'card', 'transfer', 'other');--> statement-breakpoint
CREATE TYPE "public"."care_session_outcome" AS ENUM('done', 'missed');--> statement-breakpoint
CREATE TYPE "public"."pix_key_type" AS ENUM('random', 'cpf', 'cnpj', 'phone', 'email');--> statement-breakpoint
CREATE TABLE "care_charges" (
	"id" uuid PRIMARY KEY NOT NULL,
	"package_id" uuid NOT NULL,
	"token" text NOT NULL,
	"txid" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_charges_token_unique" UNIQUE("token"),
	CONSTRAINT "care_charges_amount_check" CHECK ("care_charges"."amount_cents" between 1 and 10000000)
);
--> statement-breakpoint
ALTER TABLE "care_charges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "care_packages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"kind" "care_package_kind" NOT NULL,
	"description" text NOT NULL,
	"session_count" smallint NOT NULL,
	"used_before" smallint DEFAULT 0 NOT NULL,
	"price_cents" integer NOT NULL,
	"contracted_on" date NOT NULL,
	"payment_due_on" date,
	"valid_until" date,
	"closed_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_packages_count_check" CHECK ("care_packages"."session_count" between 1 and 100),
	CONSTRAINT "care_packages_used_check" CHECK ("care_packages"."used_before" between 0 and "care_packages"."session_count"),
	CONSTRAINT "care_packages_single_check" CHECK ("care_packages"."kind" <> 'single' or ("care_packages"."session_count" = 1 and "care_packages"."used_before" = 0)),
	CONSTRAINT "care_packages_price_check" CHECK ("care_packages"."price_cents" between 0 and 10000000)
);
--> statement-breakpoint
ALTER TABLE "care_packages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "care_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"package_id" uuid NOT NULL,
	"kind" "care_payment_kind" NOT NULL,
	"amount_cents" integer NOT NULL,
	"paid_on" date NOT NULL,
	"method" "care_payment_method" NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_payments_amount_check" CHECK ("care_payments"."amount_cents" between 1 and 10000000)
);
--> statement-breakpoint
ALTER TABLE "care_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "care_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"package_id" uuid,
	"occurred_on" date NOT NULL,
	"outcome" "care_session_outcome" NOT NULL,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "care_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "pix_settings" (
	"nutritionist_id" uuid PRIMARY KEY NOT NULL,
	"key_type" "pix_key_type" NOT NULL,
	"key" text NOT NULL,
	"holder_name" text NOT NULL,
	"city" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pix_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_charges" ADD CONSTRAINT "care_charges_package_id_care_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."care_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_packages" ADD CONSTRAINT "care_packages_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_payments" ADD CONSTRAINT "care_payments_package_id_care_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."care_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_sessions" ADD CONSTRAINT "care_sessions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_sessions" ADD CONSTRAINT "care_sessions_package_id_care_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."care_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pix_settings" ADD CONSTRAINT "pix_settings_nutritionist_id_nutritionists_user_id_fk" FOREIGN KEY ("nutritionist_id") REFERENCES "public"."nutritionists"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "care_charges_package_idx" ON "care_charges" USING btree ("package_id");--> statement-breakpoint
CREATE UNIQUE INDEX "care_charges_open_key" ON "care_charges" USING btree ("package_id") WHERE "care_charges"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "care_packages_patient_idx" ON "care_packages" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "care_payments_package_idx" ON "care_payments" USING btree ("package_id");--> statement-breakpoint
CREATE INDEX "care_sessions_patient_idx" ON "care_sessions" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "care_sessions_package_idx" ON "care_sessions" USING btree ("package_id");