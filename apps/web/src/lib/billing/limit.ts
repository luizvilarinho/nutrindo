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

/** Uso de pacientes diante do limite da faixa em vigor. Só na interface: a regra definitiva fica no servidor. */
export function usePlanLimit(): PlanLimit {
  const { count } = usePatientUsage();
  const plan = getPlan(useSubscription().planId);
  const max = plan.maxPatients;
  const level: LimitLevel = count >= max ? "atingido" : count >= Math.ceil(max * NEAR_LIMIT_RATIO) ? "perto" : "ok";
  return { plan, count, remaining: Math.max(0, max - count), level };
}
