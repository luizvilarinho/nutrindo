import { TRPCError } from "@trpc/server";
import {
  APP_TIME_ZONE,
  getPlan,
  MIN_PRORATION_AMOUNT,
  prorateUpgrade,
  toISODateIn,
  type PlanId,
  type UpgradeQuote,
} from "@nutrindo/core";
import { schema, type Database, type PlanChangeRow, type SubscriptionRow } from "@nutrindo/db";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DbExecutor } from "../db";
import type { BillingGateway, MpPayment, MpPreapproval } from "./gateway";
import { lockNutritionist, type ReconcileResult } from "./subscriptions";

// Subida de faixa com a diferença proporcional paga na tela, com cartão ou Pix, pela API de pagamentos.
// O valor é calculado e gravado aqui (o navegador nunca manda valor) e a faixa só muda quando um pagamento
// aprovado, consultado ou recebido da API do Mercado Pago, confere com a troca gravada.

const { planChanges, subscriptions } = schema;

const uuid = z.uuid();

/** Pagamento ainda sem resultado: não dá para substituir a troca dele. */
export const PAYMENT_IN_PROGRESS = new Set(["pending", "in_process", "authorized"]);

/** O Pix exige pelo menos 30 minutos de validade; com 1 de folga. */
export const PIX_MIN_MINUTES = 31;

/**
 * Cancela os Pix ainda não pagos da troca (antes de pagar com cartão ou de substituí-la). `busy`: há outro
 * pagamento dela sem resultado, e a troca não pode ser paga de novo nem substituída.
 */
export async function releasePendingPix(gateway: BillingGateway, changeId: string): Promise<"free" | "busy"> {
  let busy = false;
  for (const payment of await gateway.searchPayments(changeId)) {
    if (payment.method === "pix" && payment.status === "pending") await gateway.cancelPayment(payment.id);
    else if (PAYMENT_IN_PROGRESS.has(payment.status)) busy = true;
  }
  return busy ? "busy" : "free";
}

/** A subida pendente mais recente do nutricionista (pode já ter expirado). */
export async function loadPendingChange(db: DbExecutor, nutritionistId: string): Promise<PlanChangeRow | null> {
  const [row] = await db
    .select()
    .from(planChanges)
    .where(and(eq(planChanges.nutritionistId, nutritionistId), eq(planChanges.status, "pending")))
    .orderBy(desc(planChanges.createdAt))
    .limit(1);
  return row ?? null;
}

/** Encerra as subidas pendentes. Um pagamento delas que ainda chegar não libera a faixa (fica para estorno). */
export async function cancelPendingChanges(tx: DbExecutor, nutritionistId: string): Promise<void> {
  await tx
    .update(planChanges)
    .set({ status: "canceled" })
    .where(and(eq(planChanges.nutritionistId, nutritionistId), eq(planChanges.status, "pending")));
}

/**
 * Orçamento da subida. As datas do ciclo vêm de um GET atual da assinatura no Mercado Pago, nunca do
 * navegador nem só do banco. Devolve também a próxima cobrança, para gravar.
 */
export async function quoteUpgrade(
  gateway: BillingGateway,
  row: SubscriptionRow,
  fromPlanId: PlanId,
  toPlanId: PlanId,
  now: Date,
): Promise<{ quote: UpgradeQuote; nextPaymentDate: Date }> {
  const mp = await gateway.getPreapproval(row.mpPreapprovalId);
  if (mp.status !== "authorized" || !mp.nextPaymentDate || mp.nextPaymentDate <= now) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Ainda não sabemos a data da próxima cobrança. Tente de novo em instantes." });
  }
  const nextChargeAt = toISODateIn(mp.nextPaymentDate, APP_TIME_ZONE);
  const proration = prorateUpgrade({
    fromPrice: getPlan(fromPlanId).monthlyPrice,
    toPrice: getPlan(toPlanId).monthlyPrice,
    today: toISODateIn(now, APP_TIME_ZONE),
    nextCharge: nextChargeAt,
  });
  return {
    quote: { ...proration, planId: toPlanId, nextChargeAt, chargeNow: proration.amount >= MIN_PRORATION_AMOUNT },
    nextPaymentDate: mp.nextPaymentDate,
  };
}

/**
 * Por que um pagamento aprovado não libera a troca; null libera. Confere referência, valor, moeda,
 * expiração, a assinatura e o ciclo (se renovou depois da troca, o valor calculado não vale mais).
 */
export function paymentProblem(
  change: PlanChangeRow,
  payment: MpPayment,
  subscription: SubscriptionRow | null,
  mp: MpPreapproval | null,
  now: Date,
): string | null {
  if (change.status !== "pending") return "troca encerrada";
  if (payment.externalReference !== change.id) return "referência";
  if (payment.currency !== "BRL") return "moeda";
  if (payment.amount === null || Math.round(payment.amount * 100) !== change.amountCents) return "valor";
  if ((payment.dateApproved ?? now) > change.expiresAt) return "troca expirada";
  if (subscription?.id !== change.subscriptionId || subscription.status !== "active" || subscription.overdueSince) return "assinatura";
  const sameCycle =
    mp?.status === "authorized" &&
    mp.nextPaymentDate !== null &&
    toISODateIn(mp.nextPaymentDate, APP_TIME_ZONE) === toISODateIn(change.cycleEnd, APP_TIME_ZONE);
  return sameCycle ? null : "ciclo renovado";
}

/**
 * Aplica um pagamento consultado na API do Mercado Pago. Aprovado e conferido: faixa maior na hora e o
 * valor mensal novo na assinatura. Idempotente: o mesmo pagamento de novo não muda nada, e um segundo
 * pagamento da mesma troca não libera de novo. `unknown`: pagamento que não é de uma troca do Nutrindo.
 */
export async function applyChangePayment(db: Database, gateway: BillingGateway, payment: MpPayment, now: Date): Promise<ReconcileResult> {
  const ref = payment.externalReference;
  if (!ref || !uuid.safeParse(ref).success) return "unknown";
  const [found] = await db.select().from(planChanges).where(eq(planChanges.id, ref)).limit(1);
  if (!found) return "unknown";
  if (payment.status !== "approved") return "unchanged";
  // Ciclo atual direto do Mercado Pago, fora da transação.
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.id, found.subscriptionId)).limit(1);
  const mp = sub && found.status === "pending" ? await gateway.getPreapproval(sub.mpPreapprovalId) : null;

  return db.transaction(async (tx) => {
    await lockNutritionist(tx, found.nutritionistId);
    const [change] = await tx.select().from(planChanges).where(eq(planChanges.id, ref)).limit(1).for("update");
    if (!change || change.mpPaymentId === payment.id) return "unchanged";
    if (change.status === "applied") {
      console.warn(`Troca ${change.id}: pagamento duplicado ${payment.id} não libera de novo. Estorne no painel do Mercado Pago.`);
      return "refused";
    }
    const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.id, change.subscriptionId)).limit(1).for("update");
    const problem = paymentProblem(change, payment, row ?? null, mp, now);
    if (problem || !row) {
      await tx
        .update(planChanges)
        .set({ status: "canceled", ...(change.mpPaymentId ? {} : { mpPaymentId: payment.id }) })
        .where(eq(planChanges.id, change.id));
      console.warn(`Troca ${change.id}: pagamento ${payment.id} não liberou a faixa (${problem}). Estorne no painel do Mercado Pago.`);
      return "refused";
    }
    await gateway.updateAmount(row.mpPreapprovalId, getPlan(change.toPlanId).monthlyPrice);
    await tx.update(subscriptions).set({ planId: change.toPlanId, scheduledPlanId: null, scheduledFrom: null }).where(eq(subscriptions.id, row.id));
    await tx.update(planChanges).set({ status: "applied", mpPaymentId: payment.id, appliedAt: now }).where(eq(planChanges.id, change.id));
    return "updated";
  });
}

/** Webhook do tópico `payment`: consulta o pagamento pelo id e aplica. */
export async function reconcilePayment(db: Database, gateway: BillingGateway, paymentId: string, now: Date): Promise<ReconcileResult> {
  return applyChangePayment(db, gateway, await gateway.getPayment(paymentId), now);
}

/** Tela de pagamento e Meu plano: procura os pagamentos da troca no Mercado Pago e aplica os aprovados. */
export async function reconcileChange(db: Database, gateway: BillingGateway, changeId: string, now: Date): Promise<void> {
  for (const payment of await gateway.searchPayments(changeId)) {
    if (payment.status === "approved") await applyChangePayment(db, gateway, payment, now);
  }
}
