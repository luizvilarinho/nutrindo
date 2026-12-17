import { NEAR_LIMIT_RATIO, getPlan, type Plan } from "./plans";
import { useSubscription } from "./subscription";
import { usePatientUsage } from "./usage";

export type LimitLevel = "ok" | "perto" | "atingido";

export type PlanLimit = {
  plan: Plan;
  count: number;
  /** Quantos pacientes ainda cabem na faixa (nunca negativo). */
  remaining: number;
  level: LimitLevel;
};

/**
 * Uso de pacientes diante do limite da faixa efetiva (vinda do servidor). Só na interface: a regra
 * definitiva é conferida no servidor. Enquanto a assinatura ou a contagem carregam (ou se a assinatura não
 * carregar), não avisa nem bloqueia.
 */
export function usePlanLimit(): PlanLimit {
  const { count, isPending: usagePending } = usePatientUsage();
  const subscription = useSubscription();
  const plan = getPlan(subscription.planId);
  if (subscription.isPending || subscription.isError || usagePending) return { plan, count, remaining: Infinity, level: "ok" };
  const max = plan.maxPatients;
  const level: LimitLevel = count >= max ? "atingido" : count >= Math.ceil(max * NEAR_LIMIT_RATIO) ? "perto" : "ok";
  return { plan, count, remaining: Math.max(0, max - count), level };
}
