import { TRPCError } from "@trpc/server";
import {
  addDays,
  APP_TIME_ZONE,
  effectivePlanId,
  getPlan,
  OVERDUE_GRACE_DAYS,
  overdueExpired,
  toISODateIn,
  type SubscriptionSnapshot,
  type SubscriptionView,
} from "@nutrindo/core";
import { schema, type Database, type NewSubscriptionRow, type PlanChangeRow, type SubscriptionRow } from "@nutrindo/db";
import { and, eq, gt, inArray, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { emitConversion, nutritionistOrigin, type ConversionTracker } from "../conversion";
import type { DbExecutor } from "../db";
import { BillingGatewayError, type BillingGateway, type MpPreapproval } from "./gateway";

// Estado da assinatura: leitura, reconciliação com o Mercado Pago (fonte da verdade) e expiração do atraso.

const { nutritionists, patients, subscriptions } = schema;

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_STATUSES = ["pending", "active"] as const;
const uuid = z.uuid();

/**
 * Trava a linha do nutricionista até o fim da transação: serializa as ações da assinatura e a checagem de limite.
 * `NO KEY UPDATE`: as travas continuam se excluindo, mas inserções com chave estrangeira para a nutricionista
 * (planos, convites, alimentos) não ficam esperando.
 */
export async function lockNutritionist(tx: DbExecutor, nutritionistId: string): Promise<void> {
  await tx.select({ id: nutritionists.userId }).from(nutritionists).where(eq(nutritionists.userId, nutritionistId)).for("no key update");
}

/** Assinatura aberta (pendente ou ativa) e as que contam para a faixa (abertas e canceladas ainda no período pago). */
export async function loadSubscriptions(
  db: DbExecutor,
  nutritionistId: string,
  now: Date,
): Promise<{ open: SubscriptionRow | null; rows: SubscriptionRow[] }> {
  const rows = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.nutritionistId, nutritionistId),
        or(inArray(subscriptions.status, [...OPEN_STATUSES]), and(eq(subscriptions.status, "canceled"), gt(subscriptions.paidUntil, now))),
      ),
    );
  return { open: rows.find((r) => r.status !== "canceled") ?? null, rows };
}

export function toSnapshot(row: SubscriptionRow): SubscriptionSnapshot {
  return {
    planId: row.planId,
    scheduledPlanId: row.scheduledPlanId,
    scheduledFrom: row.scheduledFrom,
    status: row.status,
    overdueSince: row.overdueSince,
    paidUntil: row.paidUntil,
  };
}

function isoDate(date: Date | null): string | null {
  return date ? toISODateIn(date, APP_TIME_ZONE) : null;
}

/** A assinatura como a tela lê. `change`: subida aguardando o pagamento da diferença (veja `plan-changes.ts`). */
export function toView(rows: SubscriptionRow[], now: Date, change: PlanChangeRow | null = null): SubscriptionView {
  const planId = effectivePlanId(rows.map(toSnapshot), now);
  const open = rows.find((r) => r.status !== "canceled") ?? null;
  const active = open?.status === "active" && !overdueExpired(open, now) ? open : null;
  // A cancelada que dá a faixa: a de maior limite ainda no período pago (mesma regra de `effectivePlanId`).
  const paid = active
    ? null
    : (rows
        .filter((r) => r.status === "canceled" && r.paidUntil && r.paidUntil > now)
        .sort((a, b) => getPlan(b.planId).maxPatients - getPlan(a.planId).maxPatients)[0] ?? null);
  const status = active ? "active" : paid ? "canceled" : "free";
  const scheduled = active?.scheduledPlanId && active.scheduledFrom && active.scheduledFrom > now ? active : null;
  const overdueSince = isoDate(active?.overdueSince ?? null);
  return {
    planId,
    status,
    method: status === "free" ? null : "cartao",
    nextChargeAt: isoDate(active?.nextPaymentDate ?? null),
    scheduledPlanId: scheduled?.scheduledPlanId ?? null,
    scheduledAt: isoDate(scheduled?.scheduledFrom ?? null),
    overdueSince,
    overdueUntil: overdueSince ? addDays(overdueSince, OVERDUE_GRACE_DAYS) : null,
    paidUntil: isoDate(paid?.paidUntil ?? null),
    pending: open?.status === "pending" ? { planId: open.planId, state: open.overdueSince ? "recusado" : "processando" } : null,
    upgrade:
      active && change?.status === "pending" && change.subscriptionId === active.id && change.expiresAt > now
        ? { planId: change.toPlanId, amount: change.amountCents / 100, expiresAt: change.expiresAt.toISOString() }
        : null,
  };
}

type SubscriptionPatch = Partial<Omit<NewSubscriptionRow, "id" | "nutritionistId" | "mpPreapprovalId" | "createdAt">>;

function graceEnd(overdueSince: Date): Date {
  return new Date(overdueSince.getTime() + OVERDUE_GRACE_DAYS * DAY_MS);
}

/** Patch da linha diante do estado atual da assinatura no Mercado Pago. Puro: repetir dá o mesmo resultado. */
export function applyPreapproval(row: SubscriptionRow, mp: MpPreapproval, now: Date): SubscriptionPatch {
  if (mp.status === "canceled") {
    if (row.status === "canceled") return {};
    return {
      status: "canceled",
      canceledAt: now,
      // Em atraso, a faixa paga vai até o fim do prazo para regularizar.
      paidUntil: row.status === "active" ? (row.overdueSince ? graceEnd(row.overdueSince) : (row.nextPaymentDate ?? now)) : null,
      scheduledPlanId: null,
      scheduledFrom: null,
    };
  }
  if (row.status === "canceled") {
    // Cancelamento não tem volta no Mercado Pago: uma linha cancelada aqui não reabre.
    console.warn(`Assinatura ${row.id}: cancelada no Nutrindo, mas ${mp.status} no Mercado Pago.`);
    return {};
  }
  const patch: SubscriptionPatch = {};
  if (row.status === "pending" && (mp.status === "authorized" || mp.status === "paused") && mp.chargedQuantity >= 1) {
    patch.status = "active";
    patch.overdueSince = null;
  }
  if (mp.nextPaymentDate) patch.nextPaymentDate = mp.nextPaymentDate;
  if (row.scheduledPlanId && row.scheduledFrom && row.scheduledFrom <= now) {
    patch.planId = row.scheduledPlanId;
    patch.scheduledPlanId = null;
    patch.scheduledFrom = null;
  }
  return patch;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

/** Só o que muda de fato (para responder "unchanged" a um evento repetido). */
function changedOnly(row: SubscriptionRow, patch: SubscriptionPatch): SubscriptionPatch {
  return Object.fromEntries(Object.entries(patch).filter(([k, v]) => !sameValue(row[k as keyof SubscriptionRow], v)));
}

/**
 * Eventos de conversão de uma mudança já gravada: a 1ª ativação paga (pendente → ativa) e a troca de faixa
 * agendada que passou a valer. Renovação não muda nenhum dos dois e não dispara nada; evento repetido do
 * Mercado Pago chega com o patch vazio.
 */
async function emitSubscriptionConversions(
  db: DbExecutor,
  conversions: ConversionTracker | null | undefined,
  row: SubscriptionRow,
  patch: SubscriptionPatch,
): Promise<void> {
  if (row.status === "pending" && patch.status === "active") {
    const faixa = patch.planId ?? row.planId;
    await emitConversion(conversions, async () => ({
      name: "assinatura_paga",
      props: { faixa, origem: await nutritionistOrigin(db, row.nutritionistId) },
    }));
  } else if (row.status === "active" && patch.planId && patch.planId !== row.planId) {
    await emitConversion(conversions, { name: "faixa_alterada", props: { faixa: patch.planId } });
  }
}

/** `refused`: pagamento da diferença que não libera a subida (veja `plan-changes.ts`). */
export type ReconcileResult = "updated" | "unchanged" | "unknown" | "refused";

/**
 * Consulta a assinatura no Mercado Pago e grava o estado. Chamada pelo webhook e pela leitura com
 * contratação pendente. `unknown`: assinatura de outra integração da conta (não é erro). Os eventos de
 * conversão saem depois do commit, só para a transição gravada aqui.
 */
export async function reconcilePreapproval(
  db: Database,
  gateway: BillingGateway,
  mpPreapprovalId: string,
  now: Date,
  conversions?: ConversionTracker | null,
): Promise<ReconcileResult> {
  const mp = await gateway.getPreapproval(mpPreapprovalId);
  const { result, change } = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.mpPreapprovalId, mpPreapprovalId)).limit(1).for("update");
    if (!row) {
      // Autorizada com referência no formato do Nutrindo, sem linha no banco (criação que estourou o tempo ou gravação desfeita).
      if (mp.status === "authorized" && mp.externalReference && uuid.safeParse(mp.externalReference).success) {
        console.warn(
          `Assinatura ${mp.id} autorizada no Mercado Pago (referência ${mp.externalReference}) sem registro no Nutrindo. Confira, cancele e estorne no painel do Mercado Pago.`,
        );
      }
      return { result: "unknown" as const, change: null };
    }
    const patch = changedOnly(row, applyPreapproval(row, mp, now));
    if (Object.keys(patch).length === 0) return { result: "unchanged" as const, change: null };
    await tx.update(subscriptions).set(patch).where(eq(subscriptions.id, row.id));
    return { result: "updated" as const, change: { row, patch } };
  });
  if (change) await emitSubscriptionConversions(db, conversions, change.row, change.patch);
  return result;
}

/**
 * Fatura cobrada ou recusada: marca ou limpa o atraso e depois reconcilia a assinatura dela. Uma recusa
 * de um ciclo já pago depois (notificação velha, repetida ou fora de ordem) não marca atraso.
 */
export async function reconcileInvoice(
  db: Database,
  gateway: BillingGateway,
  invoiceId: string,
  now: Date,
  conversions?: ConversionTracker | null,
): Promise<ReconcileResult> {
  const invoice = await gateway.getInvoice(invoiceId);
  let staleRejection = false;
  if (invoice.paymentStatus === "rejected") {
    const mp = await gateway.getPreapproval(invoice.preapprovalId);
    staleRejection = Boolean(mp.lastChargedDate && invoice.debitDate && mp.lastChargedDate >= invoice.debitDate);
  }
  const change = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.mpPreapprovalId, invoice.preapprovalId)).limit(1).for("update");
    if (!row || row.status === "canceled") return null;
    let patch: SubscriptionPatch = {};
    if (invoice.paymentStatus === "approved") patch = { overdueSince: null, ...(row.status === "pending" ? { status: "active" as const } : {}) };
    else if (invoice.paymentStatus === "rejected" && !staleRejection) patch = { overdueSince: row.overdueSince ?? now };
    patch = changedOnly(row, patch);
    if (Object.keys(patch).length === 0) return null;
    await tx.update(subscriptions).set(patch).where(eq(subscriptions.id, row.id));
    return { row, patch };
  });
  const invoiceChanged = change !== null;
  if (change) await emitSubscriptionConversions(db, conversions, change.row, change.patch);
  const result = await reconcilePreapproval(db, gateway, invoice.preapprovalId, now, conversions);
  return invoiceChanged && result !== "unknown" ? "updated" : result;
}

/**
 * Cron diário: no 15º dia de atraso, cancela a assinatura no Mercado Pago e a conta volta à gratuita.
 * Antes confere no Mercado Pago: se houve cobrança aprovada depois do início do atraso (o webhook da
 * regularização se perdeu), só limpa o atraso.
 */
export async function expireOverdueSubscriptions(
  db: Database,
  gateway: BillingGateway,
  now: Date,
): Promise<{ canceled: number; cleared: number; failed: number }> {
  const cutoff = new Date(now.getTime() - OVERDUE_GRACE_DAYS * DAY_MS);
  const rows = await db
    .select({ id: subscriptions.id, mpPreapprovalId: subscriptions.mpPreapprovalId, overdueSince: subscriptions.overdueSince })
    .from(subscriptions)
    .where(and(inArray(subscriptions.status, [...OPEN_STATUSES]), lte(subscriptions.overdueSince, cutoff)));
  let canceled = 0;
  let cleared = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const mp = await gateway.getPreapproval(row.mpPreapprovalId).catch((e: unknown) => {
        if (e instanceof BillingGatewayError && e.status === 404) return null;
        throw e;
      });
      if (mp?.lastChargedDate && row.overdueSince && mp.lastChargedDate > row.overdueSince) {
        await db.update(subscriptions).set({ overdueSince: null }).where(eq(subscriptions.id, row.id));
        cleared += 1;
        continue;
      }
      if (mp && mp.status !== "canceled") await cancelAtMercadoPago(gateway, row.mpPreapprovalId);
      await db
        .update(subscriptions)
        .set({ status: "canceled", canceledAt: now, paidUntil: now, scheduledPlanId: null, scheduledFrom: null })
        .where(and(eq(subscriptions.id, row.id), inArray(subscriptions.status, [...OPEN_STATUSES])));
      canceled += 1;
    } catch (e) {
      failed += 1;
      console.error(`Cron de assinaturas: falha ao cancelar ${row.id} (${e instanceof Error ? e.name : "erro"}).`);
    }
  }
  return { canceled, cleared, failed };
}

/** Cancela no Mercado Pago; já cancelada ou inexistente lá conta como cancelada. */
export async function cancelAtMercadoPago(gateway: BillingGateway, id: string): Promise<void> {
  try {
    await gateway.cancelPreapproval(id);
  } catch (e) {
    if (e instanceof BillingGatewayError && e.status === 404) return;
    const mp = await gateway.getPreapproval(id).catch(() => null);
    if (mp?.status === "canceled") return;
    throw e;
  }
}

const fmt = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

/**
 * Limite de pacientes da faixa efetiva, conferido no servidor antes de cadastrar, importar ou reativar.
 * Trava o nutricionista para duas requisições ao mesmo tempo não passarem do limite.
 */
export async function assertPatientCapacity(tx: DbExecutor, nutritionistId: string, adding: number, now: Date): Promise<void> {
  await lockNutritionist(tx, nutritionistId);
  const { rows } = await loadSubscriptions(tx, nutritionistId, now);
  const plan = getPlan(effectivePlanId(rows.map(toSnapshot), now));
  const [row] = await tx
    .select({ active: sql<number>`count(*) filter (where ${patients.active})`.mapWith(Number) })
    .from(patients)
    .where(eq(patients.nutritionistId, nutritionistId));
  const count = row?.active ?? 0;
  if (count + adding <= plan.maxPatients) return;
  const message =
    adding === 1
      ? `A faixa ${plan.name} vai até ${fmt(plan.maxPatients)} pacientes e você já tem ${fmt(count)}. Mude de faixa ou desative pacientes que não atende mais.`
      : `São ${fmt(adding)} pacientes, mas a faixa ${plan.name} só comporta mais ${fmt(Math.max(0, plan.maxPatients - count))}. Mude de faixa ou reduza o arquivo.`;
  throw new TRPCError({ code: "BAD_REQUEST", message });
}
