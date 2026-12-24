// Faixas da assinatura do nutricionista e a faixa que vale em cada momento. Valores e limites:
// mude só aqui (a API, a tela e a landing leem deste arquivo).

import { daysBetween } from "./dates";

export const PLAN_IDS = ["inicial", "essencial", "profissional"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

/** Faixa da assinatura (o `Plan` do core é o plano alimentar). */
export type BillingPlan = {
  id: PlanId;
  name: string;
  /** Preço mensal em reais; 0 = gratuito. */
  monthlyPrice: number;
  /** Máximo de pacientes que contam para o limite; `Infinity` = ilimitado. */
  maxPatients: number;
  /** Dá para contratar. `false`: a faixa continua conhecida no código e no banco, mas não aparece nem é aceita. */
  offered: boolean;
};

export const FREE_PLAN_ID = "inicial" satisfies PlanId;

const FREE_PLAN: BillingPlan = { id: FREE_PLAN_ID, name: "Inicial", monthlyPrice: 0, maxPatients: 10, offered: true };

/**
 * Todas as faixas, da menor para a maior: é a ordem que diz o que é subida e o que é descida. A Profissional
 * está fora de oferta (a Essencial já é ilimitada). Para voltar a vender: ajuste preço e limites e ligue `offered`.
 */
const ALL_PLANS: BillingPlan[] = [
  FREE_PLAN,
  { id: "essencial", name: "Essencial", monthlyPrice: 65, maxPatients: Infinity, offered: true },
  { id: "profissional", name: "Profissional", monthlyPrice: 150, maxPatients: Infinity, offered: false },
];

/** Faixas à venda, da menor para a maior. */
export const PLANS: BillingPlan[] = ALL_PLANS.filter((p) => p.offered);

/** Dias para regularizar um pagamento em atraso antes de voltar ao limite da faixa gratuita. */
export const OVERDUE_GRACE_DAYS = 15;

export function findPlan(id: string | null | undefined): BillingPlan | null {
  return ALL_PLANS.find((p) => p.id === id) ?? null;
}

/** Faixa pelo id; id desconhecido cai na gratuita. */
export function getPlan(id: string | null | undefined): BillingPlan {
  return findPlan(id) ?? FREE_PLAN;
}

export function isPaidPlan(id: string | null | undefined): boolean {
  return getPlan(id).monthlyPrice > 0;
}

export function isOfferedPlan(id: string | null | undefined): boolean {
  return findPlan(id)?.offered ?? false;
}

/** Positivo se `a` é maior que `b`. Pela ordem das faixas, não pelo limite: duas podem ser ilimitadas. */
export function comparePlans(a: PlanId, b: PlanId): number {
  const rank = (id: PlanId) => ALL_PLANS.findIndex((p) => p.id === id);
  return rank(a) - rank(b);
}

export type SubscriptionStatus = "pending" | "active" | "canceled";

/** O que a regra da faixa efetiva precisa de uma assinatura guardada. */
export type SubscriptionSnapshot = {
  planId: PlanId;
  scheduledPlanId: PlanId | null;
  scheduledFrom: Date | null;
  status: SubscriptionStatus;
  overdueSince: Date | null;
  paidUntil: Date | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** O prazo para regularizar o atraso acabou. */
export function overdueExpired(sub: Pick<SubscriptionSnapshot, "overdueSince">, now: Date): boolean {
  return sub.overdueSince !== null && now.getTime() >= sub.overdueSince.getTime() + OVERDUE_GRACE_DAYS * DAY_MS;
}

/**
 * Faixa que vale agora:
 * 1. assinatura ativa sem atraso vencido: a descida agendada, se a data chegou; senão, a faixa dela;
 * 2. senão, assinatura cancelada ainda no período pago (a da maior faixa);
 * 3. senão, a gratuita. Contratação pendente nunca dá faixa.
 */
export function effectivePlanId(subs: SubscriptionSnapshot[], now: Date): PlanId {
  const active = subs.find((s) => s.status === "active" && !overdueExpired(s, now));
  if (active) {
    return active.scheduledPlanId && active.scheduledFrom && active.scheduledFrom <= now ? active.scheduledPlanId : active.planId;
  }
  const paid = subs
    .filter((s) => s.status === "canceled" && s.paidUntil && s.paidUntil > now)
    .map((s) => s.planId)
    .sort((a, b) => comparePlans(b, a))[0];
  return paid ?? FREE_PLAN_ID;
}

/**
 * Menor diferença cobrada na hora pela subida de faixa, em reais. Abaixo disso, a subida vale a partir
 * da próxima cobrança. Valor conservador: o mínimo de uma order avulsa ainda precisa ser confirmado no teste.
 */
export const MIN_PRORATION_AMOUNT = 5;

/** Minutos para pagar a diferença da subida. Depois disso, a troca expira e o valor é calculado de novo. */
export const PLAN_CHANGE_TTL_MINUTES = 60;

export type Proration = {
  /** Diferença a cobrar agora, em reais, arredondada para centavos. */
  amount: number;
  /** Dias de hoje até a próxima cobrança (0 no próprio dia da cobrança). */
  remainingDays: number;
  /** Dias do ciclo atual: da cobrança anterior (um mês antes) até a próxima. */
  cycleDays: number;
};

/** "AAAA-MM-DD" um mês antes, com o dia limitado ao fim do mês (31/03 → 28 ou 29/02). */
function previousMonthDay(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const year = m === 1 ? y - 1 : y;
  const month = m === 1 ? 12 : m - 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/**
 * Diferença proporcional da subida de faixa: (novo − atual) × dias restantes ÷ dias do ciclo.
 * Datas "AAAA-MM-DD" no fuso do app; `nextCharge` vem do Mercado Pago. A conta é em centavos.
 */
export function prorateUpgrade(input: { fromPrice: number; toPrice: number; today: string; nextCharge: string }): Proration {
  const cycleDays = daysBetween(previousMonthDay(input.nextCharge), input.nextCharge);
  const remainingDays = Math.min(cycleDays, Math.max(0, daysBetween(input.today, input.nextCharge)));
  const diffCents = Math.max(0, Math.round(input.toPrice * 100) - Math.round(input.fromPrice * 100));
  return { amount: Math.round((diffCents * remainingDays) / cycleDays) / 100, remainingDays, cycleDays };
}

/** Orçamento da subida mostrado antes de pagar. */
export type UpgradeQuote = Proration & {
  planId: PlanId;
  /** "AAAA-MM-DD" da próxima cobrança, já no preço novo. */
  nextChargeAt: string;
  /** `false`: a diferença ficou abaixo do mínimo e a subida vale a partir de `nextChargeAt`, sem pagar agora. */
  chargeNow: boolean;
};

/** Assinatura como a tela de "Meu plano" e do pagamento leem. Datas em "AAAA-MM-DD". */
export type SubscriptionView = {
  /** Faixa efetiva agora. */
  planId: PlanId;
  /** `canceled`: cancelada, com a faixa paga valendo até `paidUntil`. */
  status: "free" | "active" | "canceled";
  method: "cartao" | null;
  /** Só em `active`. */
  nextChargeAt: string | null;
  scheduledPlanId: PlanId | null;
  /** Data da troca agendada. */
  scheduledAt: string | null;
  overdueSince: string | null;
  /** `overdueSince` + `OVERDUE_GRACE_DAYS`. */
  overdueUntil: string | null;
  /** Só em `canceled`. */
  paidUntil: string | null;
  /** Contratação aberta no Mercado Pago que ainda não mudou a faixa. */
  pending: { planId: PlanId; state: "processando" | "recusado" } | null;
  /** Subida aguardando o pagamento da diferença. `expiresAt`: instante ISO em que a troca expira. */
  upgrade: { planId: PlanId; amount: number; expiresAt: string } | null;
};
