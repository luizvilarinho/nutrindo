import type { Invite, InviteStatus } from "@nutrindo/core";
import type { InviteRow } from "@nutrindo/db";

/** "Expirado" não é guardado: um convite pendente com `expires_at` no passado está expirado. */
export function toDomainInviteStatus(row: Pick<InviteRow, "status" | "expiresAt">, now: Date): InviteStatus {
  if (row.status === "accepted") return "aceito";
  if (row.status === "revoked") return "revogado";
  return row.expiresAt.getTime() <= now.getTime() ? "expirado" : "pendente";
}

export function toDomainInvite(row: InviteRow, now: Date): Invite {
  return {
    token: row.token,
    status: toDomainInviteStatus(row, now),
    channel: row.channel,
    sentAt: (row.sentAt ?? row.createdAt).toISOString(),
    ...(row.acceptedAt ? { acceptedAt: row.acceptedAt.toISOString() } : {}),
    expiresAt: row.expiresAt.toISOString(),
  };
}
