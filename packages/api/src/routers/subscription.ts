import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { comparePlans, getPlan, isOfferedPlan, isPaidPlan, overdueExpired, PLAN_CHANGE_TTL_MINUTES, PLAN_IDS, type PlanId } from "@nutrindo/core";
import { schema, type PlanChangeRow, type SubscriptionRow } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { registerCardAttempt } from "../billing/card-attempts";
import { CARD_NOT_ACCEPTED, declineMessage } from "../billing/decline";
import { BillingGatewayError, type BillingGateway, type MpCardDecline, type MpOrder } from "../billing/gateway";
import {
  applyChangeOrder,
  cancelPendingChanges,
  loadPendingChange,
  ORDER_APPROVED,
  PIX_MIN_MINUTES,
  quoteUpgrade,
  reconcileChange,
  releasePendingPix,
} from "../billing/plan-changes";
import { cancelAtMercadoPago, loadSubscriptions, lockNutritionist, reconcilePreapproval, toView } from "../billing/subscriptions";
import type { DbExecutor } from "../db";
import { createTRPCRouter, nutritionistProcedure, type AuthUser, type TRPCContext } from "../trpc";

// Assinatura do nutricionista (Mercado Pago). Em toda mudança, o Mercado Pago é chamado antes de gravar,
// dentro da transação com o nutricionista travado: se ele falhar, nada muda no banco.

const { planChanges, subscriptions } = schema;

const UNAVAILABLE = "O pagamento está indisponível no momento. Tente mais tarde.";

function requireBilling(ctx: Pick<TRPCContext, "billing">): BillingGateway {
  if (!ctx.billing) throw new TRPCError({ code: "PRECONDITION_FAILED", message: UNAVAILABLE });
  return ctx.billing;
}

/** Falha do Mercado Pago vira erro interno (o cliente vê o texto genérico; o log fica no servidor). */
async function gatewayCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof BillingGatewayError) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: e.message, cause: e });
    throw e;
  }
}

function badRequest(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}

/** O Mercado Pago responde 400 ao token inválido ou já usado: cartão não aceito. */
function cardNotAccepted(e: unknown): never {
  if (e instanceof BillingGatewayError && e.status === 400) badRequest(CARD_NOT_ACCEPTED);
  throw e;
}

/** Faixa fora de oferta: a tela não mostra, e o servidor recusa quem pedir direto. */
function requireOffered(planId: PlanId): void {
  if (!isOfferedPlan(planId)) badRequest("Esta faixa não está disponível.");
}

const PAYMENT_CONFIRMING = "O pagamento da diferença ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.";

const planInput = z.object({ planId: z.enum(PLAN_IDS) });

/** Token do cartão gerado na tela pelo formulário do Mercado Pago (uso único). Nunca o número do cartão. */
const cardToken = z.string().trim().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/);

const cardInput = z.object({
  token: cardToken,
  paymentMethodId: z.string().regex(/^[a-z0-9_]{2,40}$/),
  identification: z.object({
    type: z.enum(["CPF", "CNPJ"]),
    number: z
      .string()
      .transform((v) => v.replace(/\D/g, ""))
      .pipe(z.string().regex(/^(\d{11}|\d{14})$/)),
  }),
});

const upgradePayment = z.discriminatedUnion("method", [
  z.object({ method: z.literal("card"), card: cardInput }),
  z.object({ method: z.literal("pix") }),
]);

/** Pix da diferença, para mostrar na tela (`expiresAt` em ISO). */
export type PixView = { qrCode: string; qrCodeBase64: string; expiresAt: string };

/** Resultado da subida: agendada, paga no cartão (aprovada, em análise ou recusada) ou Pix aguardando. */
export type UpgradeResult =
  | { kind: "scheduled" }
  | { kind: "approved" }
  | { kind: "processing" }
  | { kind: "rejected"; message: string }
  | { kind: "pix"; pix: PixView };

function pixView(change: PlanChangeRow): PixView | null {
  if (!change.pixQrCode || !change.pixQrCodeBase64) return null;
  return { qrCode: change.pixQrCode, qrCodeBase64: change.pixQrCodeBase64, expiresAt: change.expiresAt.toISOString() };
}

/** Assinatura ativa e em dia, exigida para subir ou descer de faixa. */
function requireActive(open: SubscriptionRow | null, { allowOverdue = false } = {}): SubscriptionRow {
  if (open?.status !== "active") badRequest("Você não tem uma assinatura ativa.");
  if (open.overdueSince && !allowOverdue) badRequest("Regularize o pagamento antes de mudar de faixa.");
  return open;
}

async function viewOf(db: DbExecutor, nutritionistId: string, now: Date) {
  return toView((await loadSubscriptions(db, nutritionistId, now)).rows, now, await loadPendingChange(db, nutritionistId));
}

/** Assinatura ativa e em dia, e uma faixa alvo maior que a efetiva agora (que é a faixa de partida). */
async function upgradeTarget(db: DbExecutor, nutritionistId: string, planId: PlanId, now: Date) {
  requireOffered(planId);
  const { open, rows } = await loadSubscriptions(db, nutritionistId, now);
  const row = requireActive(open);
  const fromPlanId = toView(rows, now).planId;
  const target = getPlan(planId);
  if (comparePlans(target.id, fromPlanId) <= 0) badRequest("Escolha uma faixa maior que a atual.");
  return { row, fromPlanId, target };
}

/** E-mail do pagador no Mercado Pago: o da sessão, nunca do navegador. Com `MP_TEST_PAYER_EMAIL`, o do usuário de teste. */
function payerEmail(ctx: { user: AuthUser; testPayerEmail?: string | null }): string {
  return ctx.testPayerEmail || ctx.user.email;
}

function logFailure(what: string, id: string, e: unknown) {
  // A tela mostra o que está no banco; o webhook ou a próxima leitura atualizam depois.
  console.error(`Falha ao conferir ${what} ${id} no Mercado Pago (${e instanceof Error ? e.name : "erro"}).`);
}

export const subscriptionRouter = createTRPCRouter({
  /** Assinatura atual. Com contratação pendente, confere no Mercado Pago antes (tela de pagamento e Meu plano). */
  get: nutritionistProcedure.query(async ({ ctx }) => {
    const now = new Date();
    const { open } = await loadSubscriptions(ctx.db, ctx.nutritionistId, now);
    if (open?.status === "pending" && ctx.billing) {
      await reconcilePreapproval(ctx.db, ctx.billing, open.mpPreapprovalId, now, ctx.conversions).catch((e: unknown) => logFailure("a assinatura", open.id, e));
    }
    // Subida aguardando a diferença: procura o pagamento enquanto a troca não expira.
    const change = await loadPendingChange(ctx.db, ctx.nutritionistId);
    if (change && change.expiresAt > now && ctx.billing) {
      await reconcileChange(ctx.db, ctx.billing, change, now, ctx.conversions).catch((e: unknown) => logFailure("a troca", change.id, e));
    }
    return viewOf(ctx.db, ctx.nutritionistId, now);
  }),

  /** Orçamento da subida de faixa, mostrado antes de pagar. Não grava nada. */
  upgradeQuote: nutritionistProcedure.input(planInput).query(async ({ ctx, input }) => {
    const billing = requireBilling(ctx);
    const now = new Date();
    const { row, fromPlanId, target } = await upgradeTarget(ctx.db, ctx.nutritionistId, input.planId, now);
    return (await gatewayCall(() => quoteUpgrade(billing, row, fromPlanId, target.id, now))).quote;
  }),

  /**
   * Contratação de uma faixa paga: cria a assinatura já autorizada no cartão informado na tela. A linha fica
   * pendente até a primeira cobrança ser aprovada (webhook ou leitura). Cartão recusado: nada é gravado.
   */
  startCheckout: nutritionistProcedure
    .input(z.object({ planId: z.enum(PLAN_IDS), cardToken }))
    .mutation(async ({ ctx, input }) => {
      const billing = requireBilling(ctx);
      if (!ctx.appUrl) throw new TRPCError({ code: "PRECONDITION_FAILED", message: UNAVAILABLE });
      if (!isPaidPlan(input.planId)) badRequest("Escolha uma faixa paga.");
      requireOffered(input.planId);
      const plan = getPlan(input.planId);
      const now = new Date();
      await registerCardAttempt(ctx.db, ctx.nutritionistId, "checkout", now);
      // Assinatura criada no Mercado Pago: se a gravação falhar depois, é cancelada lá.
      const created: { id: string | null } = { id: null };
      try {
        await ctx.db.transaction(async (tx) => {
          await lockNutritionist(tx, ctx.nutritionistId);
          const { open } = await loadSubscriptions(tx, ctx.nutritionistId, now);
          if (open?.status === "active" && overdueExpired(open, now)) {
            // Prazo do atraso vencido e o cron ainda não passou: encerra aqui para a pessoa poder assinar de novo.
            await gatewayCall(() => cancelAtMercadoPago(billing, open.mpPreapprovalId));
            await tx
              .update(subscriptions)
              .set({ status: "canceled", canceledAt: now, paidUntil: now, scheduledPlanId: null, scheduledFrom: null })
              .where(eq(subscriptions.id, open.id));
          } else if (open?.status === "active") {
            badRequest("Você já tem uma assinatura ativa. Mude de faixa em Meu plano.");
          }
          if (open?.status === "pending") {
            // Só substitui a contratação sem cobrança: cancelada ou inexistente no Mercado Pago, recusada na
            // primeira cobrança, ou do checkout antigo ainda pendente. Autorizada sem resultado: em processamento.
            const mp = await gatewayCall(() =>
              billing.getPreapproval(open.mpPreapprovalId).catch((e: unknown) => {
                if (e instanceof BillingGatewayError && e.status === 404) return null;
                throw e;
              }),
            );
            const replaceable = !mp || mp.status === "canceled" || (mp.chargedQuantity === 0 && (mp.status === "pending" || Boolean(open.overdueSince)));
            if (!replaceable) {
              badRequest("O pagamento da sua assinatura anterior ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.");
            }
            if (mp && mp.status !== "canceled") await gatewayCall(() => cancelAtMercadoPago(billing, open.mpPreapprovalId));
            await tx.update(subscriptions).set({ status: "canceled", canceledAt: now }).where(eq(subscriptions.id, open.id));
          }
          const id = randomUUID();
          const preapproval = await gatewayCall(() =>
            billing
              .createPreapproval({
                reason: `Nutrindo, faixa ${plan.name}`,
                externalReference: id,
                payerEmail: payerEmail(ctx),
                amount: plan.monthlyPrice,
                backUrl: `${ctx.appUrl}/configuracoes`,
                cardToken: input.cardToken,
              })
              .catch(cardNotAccepted),
          );
          created.id = preapproval.id;
          await tx.insert(subscriptions).values({
            id,
            nutritionistId: ctx.nutritionistId,
            planId: plan.id,
            status: "pending",
            mpPreapprovalId: preapproval.id,
          });
        });
      } catch (e) {
        if (created.id) {
          await cancelAtMercadoPago(billing, created.id).catch(() => {});
          console.error(`Assinatura ${created.id} criada no Mercado Pago sem gravar no banco. Cancelada; confira se houve cobrança para estornar.`);
        }
        throw e;
      }
      return { ok: true as const };
    }),

  /** Pagamento em atraso: troca o cartão da assinatura. O atraso some quando o Mercado Pago aprovar a cobrança (webhook ou cron). */
  regularize: nutritionistProcedure.input(z.object({ cardToken })).mutation(async ({ ctx, input }) => {
    const billing = requireBilling(ctx);
    const { open } = await loadSubscriptions(ctx.db, ctx.nutritionistId, new Date());
    if (open?.status !== "active" || !open.overdueSince) badRequest("Não há pagamento para regularizar.");
    await registerCardAttempt(ctx.db, ctx.nutritionistId, "regularize", new Date());
    await gatewayCall(() => billing.updateCard(open.mpPreapprovalId, input.cardToken).catch(cardNotAccepted));
    return { ok: true as const };
  }),

  /**
   * Subida de faixa. Com a diferença proporcional acima do mínimo, grava a troca (válida por 1 hora) e cobra
   * na tela, no cartão ou no Pix: a faixa maior vale quando o pagamento for aprovado. A mesma troca aceita
   * várias tentativas (cartão recusado, Pix trocado por cartão). Abaixo do mínimo, a subida fica para a
   * próxima cobrança, já no valor novo.
   */
  upgrade: nutritionistProcedure
    .input(planInput.extend({ payment: upgradePayment.optional() }))
    .mutation(async ({ ctx, input }): Promise<UpgradeResult> => {
      const billing = requireBilling(ctx);
      const now = new Date();
      if (input.payment?.method === "card") await registerCardAttempt(ctx.db, ctx.nutritionistId, "upgrade", now);
      // Pagamento aprovado de uma troca anterior (webhook perdido) é aplicado ou recusado antes de criar outra.
      const previous = await loadPendingChange(ctx.db, ctx.nutritionistId);
      if (previous) await gatewayCall(() => reconcileChange(ctx.db, billing, previous, now, ctx.conversions));
      // Troca cujo Pix foi cancelado no Mercado Pago dentro da transação: se ela for desfeita, o QR não pode voltar.
      const released: { changeId: string | null } = { changeId: null };
      const outcome = await ctx.db.transaction(async (tx): Promise<UpgradeResult | { kind: "card"; order: MpOrder | MpCardDecline }> => {
        await lockNutritionist(tx, ctx.nutritionistId);
        const { row, fromPlanId, target } = await upgradeTarget(tx, ctx.nutritionistId, input.planId, now);
        const { quote, nextPaymentDate } = await gatewayCall(() => quoteUpgrade(billing, row, fromPlanId, target.id, now));

        if (!quote.chargeNow) {
          await gatewayCall(() => billing.updateAmount(row.mpPreapprovalId, target.monthlyPrice));
          await cancelPendingChanges(tx, ctx.nutritionistId);
          await tx
            .update(subscriptions)
            .set({ nextPaymentDate, scheduledPlanId: target.id, scheduledFrom: nextPaymentDate })
            .where(eq(subscriptions.id, row.id));
          return { kind: "scheduled" };
        }

        const payment = input.payment;
        if (!payment) badRequest("Escolha a forma de pagamento.");
        const amountCents = Math.round(quote.amount * 100);
        const pending = await loadPendingChange(tx, ctx.nutritionistId);
        // A mesma troca ainda válida (mesma faixa, valor e ciclo). Um Pix novo precisa de 30 minutos de validade.
        const same =
          pending &&
          pending.expiresAt > now &&
          pending.subscriptionId === row.id &&
          pending.toPlanId === target.id &&
          pending.amountCents === amountCents &&
          pending.cycleEnd.getTime() === nextPaymentDate.getTime() &&
          (payment.method !== "pix" || pending.pixQrCode || pending.expiresAt.getTime() - now.getTime() >= PIX_MIN_MINUTES * 60_000)
            ? pending
            : null;

        // Pix já gerado nesta troca: volta o mesmo, sem chamar o Mercado Pago.
        const storedPix = same && payment.method === "pix" ? pixView(same) : null;
        if (storedPix) return { kind: "pix", pix: storedPix };

        let change: PlanChangeRow;
        if (same) {
          if ((await gatewayCall(() => releasePendingPix(billing, same))) === "busy") badRequest(PAYMENT_CONFIRMING);
          if (same.pixQrCode) {
            released.changeId = same.id;
            await tx.update(planChanges).set({ pixQrCode: null, pixQrCodeBase64: null }).where(eq(planChanges.id, same.id));
          }
          change = same;
        } else {
          if (pending && (await gatewayCall(() => releasePendingPix(billing, pending))) === "busy") badRequest(PAYMENT_CONFIRMING);
          if (pending?.pixQrCode) released.changeId = pending.id;
          await cancelPendingChanges(tx, ctx.nutritionistId);
          const [inserted] = await tx
            .insert(planChanges)
            .values({
              id: randomUUID(),
              nutritionistId: ctx.nutritionistId,
              subscriptionId: row.id,
              fromPlanId,
              toPlanId: target.id,
              amountCents,
              cycleEnd: nextPaymentDate,
              status: "pending",
              expiresAt: new Date(now.getTime() + PLAN_CHANGE_TTL_MINUTES * 60_000),
            })
            .returning();
          change = inserted!;
          await tx.update(subscriptions).set({ nextPaymentDate }).where(eq(subscriptions.id, row.id));
        }

        const description = `Nutrindo, diferença para a faixa ${target.name}`;
        if (payment.method === "pix") {
          // Chave por tentativa: um Pix cancelado (troca para cartão) não volta pela idempotência.
          const pix = await gatewayCall(() =>
            billing.createPixOrder({
              description,
              externalReference: change.id,
              amount: quote.amount,
              payerEmail: payerEmail(ctx),
              expiresAt: change.expiresAt,
              idempotencyKey: `${change.id}-pix-${now.getTime()}`,
            }),
          );
          await tx
            .update(planChanges)
            .set({ method: "pix", mpOrderId: pix.id, pixQrCode: pix.qrCode, pixQrCodeBase64: pix.qrCodeBase64 })
            .where(eq(planChanges.id, change.id));
          return { kind: "pix", pix: { qrCode: pix.qrCode, qrCodeBase64: pix.qrCodeBase64, expiresAt: change.expiresAt.toISOString() } };
        }

        // O mesmo token reenviado (duplo clique) dá a mesma order no Mercado Pago.
        const tokenHash = createHash("sha256").update(payment.card.token).digest("hex").slice(0, 32);
        const charged = await gatewayCall(() =>
          billing
            .createCardOrder({
              description,
              externalReference: change.id,
              amount: quote.amount,
              payerEmail: payerEmail(ctx),
              card: payment.card,
              idempotencyKey: `${change.id}-${tokenHash}`,
            })
            .catch(cardNotAccepted),
        );
        // Recusa sem a order na resposta: fica a order anterior (já sem resultado pendente).
        await tx
          .update(planChanges)
          .set({ method: "card", ...(charged.id ? { mpOrderId: charged.id } : {}) })
          .where(eq(planChanges.id, change.id));
        return { kind: "card", order: charged };
      }).catch(async (e: unknown) => {
        const changeId = released.changeId;
        if (changeId) await ctx.db.update(planChanges).set({ pixQrCode: null, pixQrCodeBase64: null }).where(eq(planChanges.id, changeId)).catch(() => {});
        throw e;
      });

      if (outcome.kind !== "card") return outcome;
      const charged = outcome.order;
      if (charged.id !== null && charged.status === ORDER_APPROVED) {
        // A faixa maior vale na hora. Se a conferência falhar, o webhook ou a próxima leitura aplicam depois.
        const applied = await applyChangeOrder(ctx.db, billing, charged, now, ctx.conversions).catch((e: unknown) => {
          logFailure("a order", charged.id, e);
          return null;
        });
        if (applied === "refused") badRequest("Recebemos o pagamento, mas não conseguimos mudar a faixa. Fale com a equipe para o estorno.");
        return applied === "updated" || applied === "unchanged" ? { kind: "approved" } : { kind: "processing" };
      }
      if (charged.status === "failed" || charged.status === "canceled") return { kind: "rejected", message: declineMessage(charged.statusDetail) };
      return { kind: "processing" };
    }),

  /** Pix da subida para aquela faixa, enquanto a troca vale (para mostrar de novo). Só lê o banco. */
  upgradePix: nutritionistProcedure.input(planInput).query(async ({ ctx, input }): Promise<PixView | null> => {
    const change = await loadPendingChange(ctx.db, ctx.nutritionistId);
    if (!change || change.expiresAt <= new Date() || change.toPlanId !== input.planId) return null;
    return pixView(change);
  }),

  /** Descida para outra faixa paga: o valor muda na próxima cobrança e até lá vale o limite atual. */
  scheduleDowngrade: nutritionistProcedure.input(planInput).mutation(async ({ ctx, input }) => {
    const billing = requireBilling(ctx);
    requireOffered(input.planId);
    const now = new Date();
    return ctx.db.transaction(async (tx) => {
      await lockNutritionist(tx, ctx.nutritionistId);
      const row = requireActive((await loadSubscriptions(tx, ctx.nutritionistId, now)).open);
      const target = getPlan(input.planId);
      if (!isPaidPlan(target.id) || comparePlans(target.id, row.planId) >= 0) badRequest("Escolha uma faixa paga menor que a atual.");
      // A data da próxima cobrança vem do Mercado Pago: a do banco pode estar velha se um webhook se perdeu.
      const mp = await gatewayCall(() => billing.getPreapproval(row.mpPreapprovalId));
      const next = mp.nextPaymentDate ?? row.nextPaymentDate;
      if (!next || next <= now) badRequest("Ainda não sabemos a data da próxima cobrança. Tente de novo em instantes.");
      // Não confere os pacientes diante da faixa menor: quem já existe não é apagado nem bloqueado.
      await gatewayCall(() => billing.updateAmount(row.mpPreapprovalId, target.monthlyPrice));
      await cancelPendingChanges(tx, ctx.nutritionistId);
      await tx
        .update(subscriptions)
        .set({ nextPaymentDate: next, scheduledPlanId: target.id, scheduledFrom: next })
        .where(eq(subscriptions.id, row.id));
      return viewOf(tx, ctx.nutritionistId, now);
    });
  }),

  /** Desfaz a mudança agendada (descida, ou subida que ficou para a próxima cobrança): o valor volta ao da faixa atual. */
  cancelScheduledChange: nutritionistProcedure.mutation(async ({ ctx }) => {
    const billing = requireBilling(ctx);
    const now = new Date();
    return ctx.db.transaction(async (tx) => {
      await lockNutritionist(tx, ctx.nutritionistId);
      const { open } = await loadSubscriptions(tx, ctx.nutritionistId, now);
      if (open?.status !== "active" || !open.scheduledFrom || open.scheduledFrom <= now) badRequest("Não há mudança agendada para desfazer.");
      await gatewayCall(() => billing.updateAmount(open.mpPreapprovalId, getPlan(open.planId).monthlyPrice));
      await tx.update(subscriptions).set({ scheduledPlanId: null, scheduledFrom: null }).where(eq(subscriptions.id, open.id));
      return viewOf(tx, ctx.nutritionistId, now);
    });
  }),

  /**
   * Cancela a assinatura (descida para a gratuita). Não tem volta no Mercado Pago: a faixa paga vale
   * até o fim do período já pago (em atraso, acaba agora) e, para voltar, a pessoa assina de novo.
   */
  cancel: nutritionistProcedure.mutation(async ({ ctx }) => {
    const billing = requireBilling(ctx);
    const now = new Date();
    return ctx.db.transaction(async (tx) => {
      await lockNutritionist(tx, ctx.nutritionistId);
      const row = requireActive((await loadSubscriptions(tx, ctx.nutritionistId, now)).open, { allowOverdue: true });
      const mp = await gatewayCall(() => billing.getPreapproval(row.mpPreapprovalId));
      await gatewayCall(() => billing.cancelPreapproval(row.mpPreapprovalId));
      await cancelPendingChanges(tx, ctx.nutritionistId);
      await tx
        .update(subscriptions)
        .set({
          status: "canceled",
          canceledAt: now,
          paidUntil: row.overdueSince ? now : (mp.nextPaymentDate ?? row.nextPaymentDate ?? now),
          scheduledPlanId: null,
          scheduledFrom: null,
        })
        .where(eq(subscriptions.id, row.id));
      return viewOf(tx, ctx.nutritionistId, now);
    });
  }),
});
