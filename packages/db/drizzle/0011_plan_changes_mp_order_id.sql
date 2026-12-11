-- A diferença da subida de faixa passou de /v1/payments para /v1/orders: a troca guarda o id da order.
ALTER TABLE "plan_changes" RENAME COLUMN "mp_payment_id" TO "mp_order_id";--> statement-breakpoint
ALTER TABLE "plan_changes" RENAME CONSTRAINT "plan_changes_mp_payment_id_unique" TO "plan_changes_mp_order_id_unique";
