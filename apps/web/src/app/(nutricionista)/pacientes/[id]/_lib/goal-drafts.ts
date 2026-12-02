import { planGoalStatus, type PatientGoal, type PlanHeader } from "@nutrindo/core";

/**
 * Rascunhos que não usam a meta atual do paciente: cópia de uma meta anterior
 * ou criados sem meta (com o paciente já tendo meta, `sem-meta` conta como desatualizada).
 */
export function draftsWithOldGoal(drafts: PlanHeader[], currentGoal: PatientGoal | null): PlanHeader[] {
  return drafts.filter((d) => {
    const status = planGoalStatus(d, currentGoal);
    return status === "desatualizada" || (status === "sem-meta" && currentGoal !== null);
  });
}
