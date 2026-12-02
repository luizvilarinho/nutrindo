CREATE INDEX "check_ins_patient_updated_idx" ON "check_ins" USING btree ("patient_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "check_ins_plan_idx" ON "check_ins" USING btree ("plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "consents_link_active_key" ON "consents" USING btree ("user_id","patient_id","kind") WHERE "consents"."patient_id" is not null and "consents"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "consents_signup_active_key" ON "consents" USING btree ("user_id","kind") WHERE "consents"."patient_id" is null and "consents"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "invites_patient_created_idx" ON "invites" USING btree ("patient_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "plans_nutritionist_status_updated_idx" ON "plans" USING btree ("nutritionist_id","status","updated_at" DESC NULLS LAST);