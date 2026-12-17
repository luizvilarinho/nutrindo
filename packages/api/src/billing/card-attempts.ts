import { schema, type Database } from "@nutrindo/db";
import { TRPCError } from "@trpc/server";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { audit } from "../audit";
import { lockNutritionist } from "./subscriptions";

// Limite de tentativas de pagamento com cartão por nutricionista. Sem ele, uma conta nova poderia usar o
// checkout para testar cartões de terceiros (estornos e risco de bloqueio da conta no Mercado Pago).

const { auditEvents } = schema;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const CARD_ATTEMPTS_PER_HOUR = 6;
export const CARD_ATTEMPTS_PER_DAY = 15;
export const CARD_ATTEMPTS_MESSAGE =
  "Você chegou ao limite de tentativas de pagamento com cartão por agora. Tente de novo mais tarde ou escreva para contato@nutrindo.app.br.";

export type CardAttemptKind = "checkout" | "regularize" | "upgrade";

/**
 * Conta a tentativa antes de mandar o cartão ao Mercado Pago, numa transação própria: a tentativa
 * fica registrada mesmo quando o pagamento é recusado e a transação do pagamento é desfeita.
 * Acima do limite da última hora ou do último dia, recusa sem chamar o Mercado Pago.
 */
export async function registerCardAttempt(db: Database, nutritionistId: string, kind: CardAttemptKind, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    await lockNutritionist(tx, nutritionistId);
    const hourAgo = new Date(now.getTime() - HOUR_MS).toISOString();
    const [row] = await tx
      .select({
        day: count(),
        hour: sql<number>`count(*) filter (where ${auditEvents.createdAt} > ${hourAgo}::timestamptz)`.mapWith(Number),
      })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.actorUserId, nutritionistId),
          eq(auditEvents.action, "billing.card_attempt"),
          gt(auditEvents.createdAt, new Date(now.getTime() - DAY_MS)),
        ),
      );
    if ((row?.hour ?? 0) >= CARD_ATTEMPTS_PER_HOUR || (row?.day ?? 0) >= CARD_ATTEMPTS_PER_DAY) {
      throw new TRPCError({ code: "BAD_REQUEST", message: CARD_ATTEMPTS_MESSAGE });
    }
    await audit(tx, {
      actor: { userId: nutritionistId, area: "nutritionist" },
      action: "billing.card_attempt",
      resourceType: "nutritionist",
      resourceId: nutritionistId,
      metadata: { kind },
    });
  });
}
