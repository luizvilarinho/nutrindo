import {
  APP_TIME_ZONE,
  dayStatus,
  firstPublishedAt,
  type Assessment,
  type CheckIn,
  type DayStatus,
  type Patient,
  type PatientGoal,
  type PatientOverview,
} from "@nutrindo/core";

/** Meta atual: a versão mais recente (a API manda da mais antiga para a mais nova). */
export function currentGoal(patient: Pick<Patient, "goals">): PatientGoal | null {
  return patient.goals.at(-1) ?? null;
}

/** Avaliação mais recente (por data; no mesmo dia, a última registrada, pois a API manda em ordem de criação). */
export function latestAssessment(patient: Pick<Patient, "assessments">): Assessment | null {
  return [...patient.assessments].reverse().sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

/** Primeira publicação entre o plano vigente e os arquivados (marca o início da adesão). */
export function firstPublishedOf(plans: PatientOverview["plans"]): string | null {
  return firstPublishedAt([...(plans.current ? [plans.current] : []), ...plans.history]);
}

/** Estado de cada dia ("AAAA-MM-DD") a partir dos check-ins e dos dias sem dieta prevista, no fuso do app. */
export function dayStatusFrom(
  checkIns: Pick<CheckIn, "date" | "status">[],
  firstAt: string | null,
  datesOff: string[],
  now = new Date(),
): (date: string) => DayStatus {
  const byDate = new Map<string, Pick<CheckIn, "status">[]>();
  for (const c of checkIns) byDate.set(c.date, [...(byDate.get(c.date) ?? []), c]);
  return (date) =>
    dayStatus({ date, checkIns: byDate.get(date) ?? [], firstPublishedAt: firstAt, hasDiet: !datesOff.includes(date), now, tz: APP_TIME_ZONE });
}
