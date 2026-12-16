// Faixas da assinatura do nutricionista: os valores e limites ficam em `packages/core/src/billing.ts`.
// Aqui ficam só os textos e ajudas da interface.

import { SELLER } from "../legal";

export { OVERDUE_GRACE_DAYS, PLANS, findPlan, getPlan, type BillingPlan as Plan, type PlanId } from "@nutrindo/core";

/** Acima da maior faixa, a contratação é por contato com a equipe. */
export const CONTACT_TIER = {
  name: "Sob medida",
  email: SELLER.email,
  subject: "Nutrindo: mais de 500 pacientes",
};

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

export function contactHref(): string {
  return `mailto:${CONTACT_TIER.email}?subject=${encodeURIComponent(CONTACT_TIER.subject)}`;
}
