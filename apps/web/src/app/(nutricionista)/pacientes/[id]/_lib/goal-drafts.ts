import { currentGoal, planGoalStatus, planSummary } from "@/lib/mock/selectors";
import type { MockDb, Patient, Plan } from "@/lib/mock/types";

/**
 * Rascunhos que não usam a meta atual do paciente: cópia de uma meta anterior
 * ou criados sem meta (com o paciente já tendo meta, `sem-meta` conta como desatualizada).
 */
export function draftsWithOldGoal(db: MockDb, patient: Patient): Plan[] {
  const hasGoal = currentGoal(patient) !== null;
  return planSummary(db, patient.id).drafts.filter((d) => {
    const status = planGoalStatus(db, d);
    return status === "desatualizada" || (status === "sem-meta" && hasGoal);
  });
}
