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
import { emitConversion, type ConversionTracker } from "../conversion";
import type { DbExecutor } from "../db";
import type { BillingGateway, MpOrder, MpPreapproval } from "./gateway";
import { lockNutritionist, type ReconcileResult } from "./subscriptions";

// Subida de faixa com a diferença proporcional paga na tela, com cartão ou Pix, pela API de Orders.
// O valor é calculado e gravado aqui (o navegador nunca manda valor) e a faixa só muda quando uma order
// aprovada, consultada ou recebida da API do Mercado Pago, confere com a troca gravada.

const { planChanges, subscriptions } = schema;

const uuid = z.uuid();

/** Order aprovada (pagamento creditado). */
export const ORDER_APPROVED = "processed";

/** Order ainda sem resultado: não dá para substituir a troca dela. */
export const ORDER_IN_PROGRESS = new Set(["created", "processing", "action_required"]);

/** O Pix exige pelo menos 30 minutos de validade; com 1 de folga. */
export const PIX_MIN_MINUTES = 31;

/**
 * Cancela o Pix ainda não pago da última tentativa da troca (antes de pagar com cartão ou de substituí-la).
 * `busy`: a order dela está sem resultado, ou aprovada e ainda não aplicada, e a troca não pode ser paga de
 * novo nem substituída.
 */
export async function releasePendingPix(gateway: BillingGateway, change: PlanChangeRow): Promise<"free" | "busy"> {
  if (!change.mpOrderId) return "free";
  const order = await gateway.getOrder(change.mpOrderId);
  if (order.method === "pix" && order.status === "action_required") {
    await gateway.cancelOrder(order.id);
    return "free";
  }
  return order.status === ORDER_APPROVED || ORDER_IN_PROGRESS.has(order.status) ? "busy" : "free";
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
 * Por que uma order aprovada não libera a troca; null libera. Confere referência, valor, moeda,
 * expiração, a assinatura e o ciclo (se renovou depois da troca, o valor calculado não vale mais).
 */
export function paymentProblem(
  change: PlanChangeRow,
  order: MpOrder,
  subscription: SubscriptionRow | null,
  mp: MpPreapproval | null,
  now: Date,
): string | null {
  if (change.status !== "pending") return "troca encerrada";
  if (order.externalReference !== change.id) return "referência";
  if (order.currency !== "BRL") return "moeda";
  if (order.amount === null || Math.round(order.amount * 100) !== change.amountCents) return "valor";
  if ((order.dateApproved ?? now) > change.expiresAt) return "troca expirada";
  if (subscription?.id !== change.subscriptionId || subscription.status !== "active" || subscription.overdueSince) return "assinatura";
  const sameCycle =
    mp?.status === "authorized" &&
    mp.nextPaymentDate !== null &&
    toISODateIn(mp.nextPaymentDate, APP_TIME_ZONE) === toISODateIn(change.cycleEnd, APP_TIME_ZONE);
  return sameCycle ? null : "ciclo renovado";
}

/**
 * Aplica uma order consultada na API do Mercado Pago. Aprovada e conferida: faixa maior na hora e o valor
 * mensal novo na assinatura. Idempotente: a mesma order de novo não muda nada, e uma segunda order aprovada
 * da mesma troca não libera de novo. `unknown`: order que não é de uma troca do Nutrindo. A troca aplicada
 * dispara o evento `faixa_alterada` depois do commit (uma vez: só quem grava `applied` dispara).
 */
export async function applyChangeOrder(
  db: Database,
  gateway: BillingGateway,
  order: MpOrder,
  now: Date,
  conversions?: ConversionTracker | null,
): Promise<ReconcileResult> {
  const ref = order.externalReference;
  if (!ref || !uuid.safeParse(ref).success) return "unknown";
  const [found] = await db.select().from(planChanges).where(eq(planChanges.id, ref)).limit(1);
  if (!found) {
    // Order aprovada com referência no formato do Nutrindo, sem a troca no banco (gravação desfeita depois da cobrança).
    if (order.status === ORDER_APPROVED) {
      console.warn(`Order ${order.id} aprovada no Mercado Pago (referência ${ref}) sem troca no Nutrindo. Confira e estorne no painel do Mercado Pago.`);
    }
    return "unknown";
  }
  if (order.status !== ORDER_APPROVED) return "unchanged";
  // Ciclo atual direto do Mercado Pago, fora da transação.
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.id, found.subscriptionId)).limit(1);
  const mp = sub && found.status === "pending" ? await gateway.getPreapproval(sub.mpPreapprovalId) : null;

  const result = await db.transaction(async (tx): Promise<ReconcileResult> => {
    await lockNutritionist(tx, found.nutritionistId);
    const [change] = await tx.select().from(planChanges).where(eq(planChanges.id, ref)).limit(1).for("update");
    if (!change) return "unchanged";
    if (change.status === "applied") {
      if (change.mpOrderId === order.id) return "unchanged";
      console.warn(`Troca ${change.id}: order duplicada ${order.id} não libera de novo. Estorne no painel do Mercado Pago.`);
      return "refused";
    }
    const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.id, change.subscriptionId)).limit(1).for("update");
    const problem = paymentProblem(change, order, row ?? null, mp, now);
    if (problem || !row) {
      await tx.update(planChanges).set({ status: "canceled", mpOrderId: order.id }).where(eq(planChanges.id, change.id));
      console.warn(`Troca ${change.id}: order ${order.id} não liberou a faixa (${problem}). Estorne no painel do Mercado Pago.`);
      return "refused";
    }
    await gateway.updateAmount(row.mpPreapprovalId, getPlan(change.toPlanId).monthlyPrice);
    await tx.update(subscriptions).set({ planId: change.toPlanId, scheduledPlanId: null, scheduledFrom: null }).where(eq(subscriptions.id, row.id));
    await tx.update(planChanges).set({ status: "applied", mpOrderId: order.id, appliedAt: now }).where(eq(planChanges.id, change.id));
    return "updated";
  });
  if (result === "updated") await emitConversion(conversions, { name: "faixa_alterada", props: { faixa: found.toPlanId } });
  return result;
}

/** Webhook do tópico `order`: consulta a order pelo id e aplica. */
export async function reconcileOrder(
  db: Database,
  gateway: BillingGateway,
  orderId: string,
  now: Date,
  conversions?: ConversionTracker | null,
): Promise<ReconcileResult> {
  return applyChangeOrder(db, gateway, await gateway.getOrder(orderId), now, conversions);
}

/**
 * Tela de pagamento e Meu plano: consulta a order da última tentativa da troca no Mercado Pago e aplica se
 * aprovada. O Checkout Transparente documenta só a consulta da order pelo id, não a busca por `external_reference`.
 */
export async function reconcileChange(
  db: Database,
  gateway: BillingGateway,
  change: PlanChangeRow,
  now: Date,
  conversions?: ConversionTracker | null,
): Promise<void> {
  if (!change.mpOrderId) return;
  const order = await gateway.getOrder(change.mpOrderId);
  if (order.status === ORDER_APPROVED) await applyChangeOrder(db, gateway, order, now, conversions);
}
