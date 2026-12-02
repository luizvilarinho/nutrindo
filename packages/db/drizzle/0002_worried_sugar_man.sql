ALTER TABLE "foods" DROP CONSTRAINT "foods_created_by_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "foods" DROP COLUMN "created_by";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "role";--> statement-breakpoint
DROP TYPE "public"."user_role";