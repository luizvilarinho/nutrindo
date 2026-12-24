// Faixas da assinatura do nutricionista: os valores e limites ficam em `packages/core/src/billing.ts`.
// Aqui ficam só os textos e ajudas da interface.

import type { BillingPlan } from "@nutrindo/core";
import { fmtNumber } from "../format";

export { OVERDUE_GRACE_DAYS, PLANS, comparePlans, findPlan, getPlan, type BillingPlan as Plan, type PlanId } from "@nutrindo/core";

/** A partir desta fração do limite, a interface avisa que o limite está próximo. */
export const NEAR_LIMIT_RATIO = 0.8;

export type PaymentMethod = "cartao";

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cartao: "Cartão de crédito",
};

/** Id e âncora da seção "Meu plano" em Configurações. */
export const PLAN_SECTION_ID = "meu-plano";
export const PLAN_SECTION_HREF = `/configuracoes#${PLAN_SECTION_ID}`;

/** "R$ 65"; com centavos, "R$ 27,40". */
export function fmtPrice(reais: number): string {
  const cents = Number.isInteger(reais) ? 0 : 2;
  return `R$ ${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: cents, maximumFractionDigits: cents }).format(reais)}`;
}

export function isUnlimited(plan: BillingPlan): boolean {
  return !Number.isFinite(plan.maxPatients);
}

/** "até 10 pacientes" ou "pacientes ilimitados", para o meio de uma frase. */
export function patientLimitLabel(plan: BillingPlan): string {
  return isUnlimited(plan) ? "pacientes ilimitados" : `até ${fmtNumber(plan.maxPatients)} pacientes`;
}

/** O mesmo rótulo com a primeira letra maiúscula, para começar uma linha. */
export function patientLimitTitle(plan: BillingPlan): string {
  const label = patientLimitLabel(plan);
  return label.charAt(0).toUpperCase() + label.slice(1);
}
