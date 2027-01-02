import type { AppArea } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import type { DbExecutor } from "./db";

export type AuditAction =
  | "plan.published"
  | "plan.unpublished"
  | "plan.notes_updated"
  | "plan.end_changed"
  | "invite.created"
  | "invite.revoked"
  | "invite.accepted"
  | "patient.deactivated"
  | "patient.reactivated"
  | "consent.granted"
  | "export.downloaded"
  | "export.month_downloaded"
  | "import.completed"
  | "billing.card_attempt"
  | "care.package_created"
  | "care.package_updated"
  | "care.package_closed"
  | "care.package_voided"
  | "care.payment_created"
  | "care.payment_voided"
  | "care.session_created"
  | "care.session_voided"
  | "care.charge_created"
  | "pix.saved"
  | "pix.removed";

/** Só ids, contagens e enums. Nunca dado clínico, nome, e-mail, valor em dinheiro, chave Pix ou token. */
export type AuditMetadata = Record<string, string | number | boolean | null>;

export type AuditEvent = {
  actor: { userId: string; area: AppArea | null };
  action: AuditAction;
  resourceType: string;
  resourceId: string;
  patientId?: string | null;
  metadata?: AuditMetadata;
};

/** Grava o evento na mesma transação da ação (passe o `tx`). */
export async function audit(tx: DbExecutor, event: AuditEvent): Promise<void> {
  await tx.insert(schema.auditEvents).values({
    actorUserId: event.actor.userId,
    actorArea: event.actor.area,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    patientId: event.patientId ?? null,
    metadata: event.metadata ?? {},
  });
}
