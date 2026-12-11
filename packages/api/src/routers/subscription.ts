import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { getPlan, isPaidPlan, overdueExpired, PLAN_CHANGE_TTL_MINUTES, PLAN_IDS, type PlanId } from "@nutrindo/core";
import { schema, type SubscriptionRow } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { BillingGatewayError, type BillingGateway } from "../billing/gateway";
import {
  cancelPendingChanges,
  loadPendingChange,
  PAYMENT_IN_PROGRESS,
  quoteUpgrade,
  reconcileChange,
} from "../billing/plan-changes";
import { cancelAtMercadoPago, loadSubscriptions, lockNutritionist, reconcilePreapproval, toView } from "../billing/subscriptions";
import type { DbExecutor } from "../db";
import { createTRPCRouter, nutritionistProcedure, type TRPCContext } from "../trpc";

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

const planInput = z.object({ planId: z.enum(PLAN_IDS) });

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
  const { open, rows } = await loadSubscriptions(db, nutritionistId, now);
  const row = requireActive(open);
  const fromPlanId = toView(rows, now).planId;
  const target = getPlan(planId);
  if (target.maxPatients <= getPlan(fromPlanId).maxPatients) badRequest("Escolha uma faixa maior que a atual.");
  return { row, fromPlanId, target };
}

function logFailure(what: string, id: string, e: unknown) {
  // A tela mostra o que está no banco; o webhook ou a próxima leitura atualizam depois.
  console.error(`Falha ao conferir ${what} ${id} no Mercado Pago (${e instanceof Error ? e.name : "erro"}).`);
}

export const subscriptionRouter = createTRPCRouter({
  /** Assinatura atual. Com contratação pendente, confere no Mercado Pago antes (retorno do checkout e Meu plano). */
  get: nutritionistProcedure.query(async ({ ctx }) => {
    const now = new Date();
    const { open } = await loadSubscriptions(ctx.db, ctx.nutritionistId, now);
    if (open?.status === "pending" && ctx.billing) {
      await reconcilePreapproval(ctx.db, ctx.billing, open.mpPreapprovalId, now).catch((e: unknown) => logFailure("a assinatura", open.id, e));
    }
    // Subida aguardando a diferença: procura o pagamento enquanto a troca não expira.
    const change = await loadPendingChange(ctx.db, ctx.nutritionistId);
    if (change && change.expiresAt > now && ctx.billing) {
      await reconcileChange(ctx.db, ctx.billing, change.id, now).catch((e: unknown) => logFailure("a troca", change.id, e));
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

  /** Contratação de uma faixa paga: cria a assinatura pendente e devolve o link do checkout do Mercado Pago. */
  startCheckout: nutritionistProcedure
    .input(z.object({ planId: z.enum(PLAN_IDS), payerEmail: z.string().trim().toLowerCase().pipe(z.email()) }))
    .mutation(async ({ ctx, input }) => {
      const billing = requireBilling(ctx);
      if (!ctx.appUrl) throw new TRPCError({ code: "PRECONDITION_FAILED", message: UNAVAILABLE });
      if (!isPaidPlan(input.planId)) badRequest("Escolha uma faixa paga.");
      const plan = getPlan(input.planId);
      const now = new Date();
      const url = await ctx.db.transaction(async (tx) => {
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
          // Só substitui a contratação que ainda não foi paga nem autorizada no Mercado Pago.
          const mp = await gatewayCall(() =>
            billing.getPreapproval(open.mpPreapprovalId).catch((e: unknown) => {
              if (e instanceof BillingGatewayError && e.status === 404) return null;
              throw e;
            }),
          );
          if (mp && mp.status !== "canceled" && (mp.status !== "pending" || mp.chargedQuantity >= 1)) {
            badRequest("O pagamento da sua assinatura anterior ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.");
          }
          if (mp && mp.status !== "canceled") await gatewayCall(() => cancelAtMercadoPago(billing, open.mpPreapprovalId));
          await tx.update(subscriptions).set({ status: "canceled", canceledAt: now }).where(eq(subscriptions.id, open.id));
        }
        const id = randomUUID();
        const created = await gatewayCall(() =>
          billing
            .createPreapproval({
              reason: `Nutrindo, faixa ${plan.name}`,
              externalReference: id,
              payerEmail: input.payerEmail,
              amount: plan.monthlyPrice,
              backUrl: `${ctx.appUrl}/configuracoes/pagamento/retorno`,
            })
            .catch((e: unknown) => {
              // O Mercado Pago recusa o e-mail que não é de uma conta dele.
              if (e instanceof BillingGatewayError && e.status === 400) {
                badRequest("O Mercado Pago não aceitou este e-mail. Confira se é o e-mail da sua conta no Mercado Pago.");
              }
              throw e;
            }),
        );
        await tx.insert(subscriptions).values({
          id,
          nutritionistId: ctx.nutritionistId,
          planId: plan.id,
          status: "pending",
          mpPreapprovalId: created.id,
          initPoint: created.initPoint,
        });
        return created.initPoint;
      });
      return { url };
    }),

  /** Pagamento em atraso: o link da assinatura no Mercado Pago, para trocar o cartão. */
  regularize: nutritionistProcedure.mutation(async ({ ctx }) => {
    const { open } = await loadSubscriptions(ctx.db, ctx.nutritionistId, new Date());
    if (open?.status !== "active" || !open.overdueSince || !open.initPoint) badRequest("Não há pagamento para regularizar.");
    return { url: open.initPoint };
  }),

  /**
   * Subida de faixa. Com a diferença proporcional acima do mínimo, grava a troca e devolve o link do
   * Checkout Pro: a faixa maior vale quando o pagamento for aprovado. Abaixo do mínimo, a subida fica
   * para a próxima cobrança, já no valor novo (`url: null`).
   */
  upgrade: nutritionistProcedure.input(planInput).mutation(async ({ ctx, input }) => {
    const billing = requireBilling(ctx);
    if (!ctx.appUrl) throw new TRPCError({ code: "PRECONDITION_FAILED", message: UNAVAILABLE });
    const now = new Date();
    // Pagamento aprovado de uma troca anterior (webhook perdido) é aplicado ou recusado antes de criar outra.
    const previous = await loadPendingChange(ctx.db, ctx.nutritionistId);
    if (previous) await gatewayCall(() => reconcileChange(ctx.db, billing, previous.id, now));
    return ctx.db.transaction(async (tx): Promise<{ url: string | null }> => {
      await lockNutritionist(tx, ctx.nutritionistId);
      const { row, fromPlanId, target } = await upgradeTarget(tx, ctx.nutritionistId, input.planId, now);
      const { quote, nextPaymentDate } = await gatewayCall(() => quoteUpgrade(billing, row, fromPlanId, target.id, now));
      const pending = await loadPendingChange(tx, ctx.nutritionistId);

      if (!quote.chargeNow) {
        await gatewayCall(() => billing.updateAmount(row.mpPreapprovalId, target.monthlyPrice));
        await cancelPendingChanges(tx, ctx.nutritionistId);
        await tx
          .update(subscriptions)
          .set({ nextPaymentDate, scheduledPlanId: target.id, scheduledFrom: nextPaymentDate })
          .where(eq(subscriptions.id, row.id));
        return { url: null };
      }

      const amountCents = Math.round(quote.amount * 100);
      // A mesma troca ainda válida (mesma faixa, valor e ciclo): volta para o mesmo pagamento.
      if (
        pending &&
        pending.expiresAt > now &&
        pending.subscriptionId === row.id &&
        pending.toPlanId === target.id &&
        pending.amountCents === amountCents &&
        pending.cycleEnd.getTime() === nextPaymentDate.getTime()
      ) {
        return { url: pending.initPoint };
      }
      if (pending) {
        const payments = await gatewayCall(() => billing.searchPayments(pending.id));
        if (payments.some((p) => PAYMENT_IN_PROGRESS.has(p.status))) {
          badRequest("O pagamento da diferença ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.");
        }
      }
      await cancelPendingChanges(tx, ctx.nutritionistId);
      const id = randomUUID();
      const expiresAt = new Date(now.getTime() + PLAN_CHANGE_TTL_MINUTES * 60_000);
      const preference = await gatewayCall(() =>
        billing.createPreference({
          title: `Nutrindo, diferença para a faixa ${target.name}`,
          externalReference: id,
          amount: quote.amount,
          backUrl: `${ctx.appUrl}/configuracoes/pagamento/retorno`,
          expiresAt,
        }),
      );
      await tx.insert(planChanges).values({
        id,
        nutritionistId: ctx.nutritionistId,
        subscriptionId: row.id,
        fromPlanId,
        toPlanId: target.id,
        amountCents,
        cycleEnd: nextPaymentDate,
        status: "pending",
        mpPreferenceId: preference.id,
        initPoint: preference.initPoint,
        expiresAt,
      });
      await tx.update(subscriptions).set({ nextPaymentDate }).where(eq(subscriptions.id, row.id));
      return { url: preference.initPoint };
    });
  }),

  /** Descida para outra faixa paga: o valor muda na próxima cobrança e até lá vale o limite atual. */
  scheduleDowngrade: nutritionistProcedure.input(planInput).mutation(async ({ ctx, input }) => {
    const billing = requireBilling(ctx);
    const now = new Date();
    return ctx.db.transaction(async (tx) => {
      await lockNutritionist(tx, ctx.nutritionistId);
      const row = requireActive((await loadSubscriptions(tx, ctx.nutritionistId, now)).open);
      const target = getPlan(input.planId);
      if (!isPaidPlan(target.id) || target.maxPatients >= getPlan(row.planId).maxPatients) badRequest("Escolha uma faixa paga menor que a atual.");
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
