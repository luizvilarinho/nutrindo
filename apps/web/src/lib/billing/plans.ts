// Faixas da assinatura do nutricionista. Valores e limites ainda em validação: mude só aqui.

export type PlanId = "inicial" | "essencial" | "profissional";

export type Plan = {
  id: PlanId;
  name: string;
  /** Preço mensal em reais; 0 = gratuito. */
  monthlyPrice: number;
  /** Máximo de pacientes que contam para o limite. */
  maxPatients: number;
};

const FREE_PLAN: Plan = { id: "inicial", name: "Inicial", monthlyPrice: 0, maxPatients: 10 };

/** Em ordem crescente de limite. */
export const PLANS: Plan[] = [
  FREE_PLAN,
  { id: "essencial", name: "Essencial", monthlyPrice: 65, maxPatients: 100 },
  { id: "profissional", name: "Profissional", monthlyPrice: 150, maxPatients: 500 },
];

/** Acima da maior faixa, a contratação é por contato com a equipe. */
export const CONTACT_TIER = {
  name: "Sob medida",
  email: "luizvilarinho@gmail.com",
  subject: "Nutrindo: mais de 500 pacientes",
};

/** A partir desta fração do limite, a interface avisa que o limite está próximo. */
export const NEAR_LIMIT_RATIO = 0.8;

/** Dias para regularizar um pagamento em atraso antes de voltar ao limite da faixa gratuita. */
export const OVERDUE_GRACE_DAYS = 15;

export type PaymentMethod = "cartao" | "pix_automatico" | "boleto";

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cartao: "Cartão de crédito",
  pix_automatico: "Pix Automático",
  boleto: "Boleto",
};

/** Id e âncora da seção "Meu plano" em Configurações. */
export const PLAN_SECTION_ID = "meu-plano";
export const PLAN_SECTION_HREF = `/configuracoes#${PLAN_SECTION_ID}`;

export function findPlan(id: string | null | undefined): Plan | null {
  return PLANS.find((p) => p.id === id) ?? null;
}

/** Faixa pelo id; id desconhecido cai na gratuita. */
export function getPlan(id: string | null | undefined): Plan {
  return findPlan(id) ?? FREE_PLAN;
}

/** "R$ 65". */
export function fmtPrice(reais: number): string {
  return `R$ ${new Intl.NumberFormat("pt-BR").format(reais)}`;
}

export function contactHref(): string {
  return `mailto:${CONTACT_TIER.email}?subject=${encodeURIComponent(CONTACT_TIER.subject)}`;
}
