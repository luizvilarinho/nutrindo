// Seletores puros sobre o MockDb: (db, ...) => valor. Não alteram o db.
// As regras ficam em @nutrindo/core; aqui só se montam as entradas a partir do banco de mentira.
import {
  APP_TIME_ZONE,
  adherence as coreAdherence,
  attentionList as coreAttentionList,
  buildPatientRow,
  dayStatus as coreDayStatus,
  filterPatientRows,
  firstPublishedAt as coreFirstPublishedAt,
  planGoalStatus as corePlanGoalStatus,
  planSummary as corePlanSummary,
  publishChecks as corePublishChecks,
  recentNote as coreRecentNote,
  resolveItem as coreResolveItem,
  resolveMeal as coreResolveMeal,
  resolveMeals as coreResolveMeals,
  sortPatientRows,
  todayActivity as coreTodayActivity,
  validateForPublish as coreValidateForPublish,
  type ActivityEntry as CoreActivityEntry,
  type Adherence,
  type AttentionEntry as CoreAttentionEntry,
  type DayStatus,
  type PatientListFilter,
  type PlanGoalStatus,
  type PlanSummary,
  type PublishCheck,
  type ResolvedItem,
  type ResolvedMeal,
  type ResolvedPlan,
} from "@nutrindo/core";
import type { CheckIn, Food, Meal, MockDb, Patient, PatientGoal, Plan, PlanItem, Substitution, Template } from "./types";

export { accessStatus, freezeMeals, patientNeedsConsent, usableInviteToken } from "@nutrindo/core";
export type {
  AccessStatus,
  Adherence,
  AttentionReason,
  DayStatus,
  PatientFocus,
  PatientListFilter,
  PatientSort,
  PlanGoalStatus,
  PlanListStatus,
  PlanSummary,
  ResolvedItem,
  ResolvedMeal,
  ResolvedOption,
  ResolvedPlan,
  ResolvedPlanItem,
} from "@nutrindo/core";

export type AttentionEntry = CoreAttentionEntry<Patient>;
export type ActivityEntry = CoreActivityEntry<Patient, Plan>;

// ---------- pacientes ----------

export function getPatient(db: MockDb, id: string): Patient | null {
  return db.patients.find((p) => p.id === id) ?? null;
}

/** Meta atual = a versão mais recente. */
export function currentGoal(patient: Patient): PatientGoal | null {
  return patient.goals.length ? patient.goals[patient.goals.length - 1] : null;
}

/** Avaliação mais recente (por data). */
export function latestAssessment(patient: Patient) {
  return [...patient.assessments].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export function listPatients(db: MockDb, filter: PatientListFilter = {}, now: Date = new Date()): Patient[] {
  const attention = new Map(attentionList(db, now).map((e) => [e.patient.id, e]));
  const rows = db.patients.map((p) =>
    buildPatientRow({
      patient: p,
      plans: planSummary(db, p.id),
      lastCheckIn: lastCheckIn(db, p.id),
      adherence7: adherence(db, p.id, 7, now),
      attention: attention.get(p.id) ?? null,
      recentNote: null,
    }),
  );
  const byId = new Map(db.patients.map((p) => [p.id, p]));
  return sortPatientRows(filterPatientRows(rows, filter), filter.sort).map((r) => byId.get(r.id)!);
}

export function inviteByToken(db: MockDb, token: string) {
  const patient = db.patients.find((p) => p.invite?.token === token);
  return patient && patient.invite ? { patient, invite: patient.invite } : null;
}

// ---------- planos ----------

export function getPlan(db: MockDb, id: string): Plan | null {
  return db.plans.find((p) => p.id === id) ?? null;
}

export function planSummary(db: MockDb, patientId: string): PlanSummary {
  return corePlanSummary(db.plans.filter((p) => p.patientId === patientId));
}

/**
 * Situação da meta do plano em relação à meta atual do paciente.
 * `desatualizada`: a cópia veio de uma versão antiga; `propria`: editada no plano.
 */
export function planGoalStatus(db: MockDb, plan: Plan): PlanGoalStatus {
  const patient = getPatient(db, plan.patientId);
  return corePlanGoalStatus(plan, patient ? currentGoal(patient) : null);
}

export function templatesByKind(db: MockDb, kind: Template["kind"]): Template[] {
  return db.templates.filter((t) => t.kind === kind).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Planos (qualquer status) que usam o alimento em itens, substituições ou opções. */
export function plansUsingFood(db: MockDb, foodId: string): Plan[] {
  const uses = (items: PlanItem[]) => items.some((i) => i.foodId === foodId || i.substitutions.some((s) => s.foodId === foodId));
  return db.plans.filter((p) => p.meals.some((m) => uses(m.items) || m.options.some((o) => uses(o.items))));
}

/** Itens e substituições de rascunhos que usam a medida caseira do alimento. */
export function draftMeasureUses(db: MockDb, foodId: string, measureId: string): { items: number; subs: number } {
  const uses = (r: Substitution) => r.foodId === foodId && r.measureId === measureId;
  const count = { items: 0, subs: 0 };
  for (const p of db.plans) {
    if (p.status !== "rascunho") continue;
    for (const i of p.meals.flatMap((m) => [...m.items, ...m.options.flatMap((o) => o.items)])) {
      if (uses(i)) count.items++;
      count.subs += i.substitutions.filter(uses).length;
    }
  }
  return count;
}

// ---------- alimentos e cálculo ----------

const foodsCache = new WeakMap<Food[], Map<string, Food>>();

/** Mapa id → alimento, memorizado pela referência de `db.foods`. */
export function foodsById(db: MockDb): Map<string, Food> {
  let map = foodsCache.get(db.foods);
  if (!map) {
    map = new Map(db.foods.map((f) => [f.id, f]));
    foodsCache.set(db.foods, map);
  }
  return map;
}

export function resolveItem(db: MockDb, item: Substitution): ResolvedItem {
  return coreResolveItem(foodsById(db), item);
}

export function resolveMeal(db: MockDb, meal: Meal): ResolvedMeal {
  return coreResolveMeal(foodsById(db), meal);
}

/**
 * Resolve refeições (plano ou modelo). Mantém a ordem do array (a do construtor);
 * `byTime` ordena por horário (área do paciente, PDF).
 */
export function resolveMeals(db: MockDb, meals: Meal[], options: { byTime?: boolean } = {}): ResolvedPlan {
  return coreResolveMeals(foodsById(db), meals, options);
}

export function resolvePlan(db: MockDb, plan: Plan, options: { byTime?: boolean } = {}): ResolvedPlan {
  return resolveMeals(db, plan.meals, options);
}

/** Bloqueios e avisos antes de publicar. */
export function validateForPublish(db: MockDb, planId: string): PublishCheck {
  const plan = getPlan(db, planId);
  if (!plan) return { errors: ["Plano não encontrado."], warnings: [] };
  return coreValidateForPublish(foodsById(db), plan);
}

/** Conferência antes de publicar: os bloqueios e avisos de `validateForPublish` mais os avisos da meta. */
export function publishChecks(db: MockDb, planId: string): PublishCheck {
  const plan = getPlan(db, planId);
  if (!plan) return { errors: ["Plano não encontrado."], warnings: [] };
  return corePublishChecks(foodsById(db), plan);
}

// ---------- check-ins e adesão ----------

export function checkInsOf(db: MockDb, patientId: string): CheckIn[] {
  return db.checkIns.filter((c) => c.patientId === patientId).sort((a, b) => b.at.localeCompare(a.at));
}

export function checkInsFor(db: MockDb, patientId: string, date: string): CheckIn[] {
  return db.checkIns.filter((c) => c.patientId === patientId && c.date === date).sort((a, b) => a.at.localeCompare(b.at));
}

export function lastCheckIn(db: MockDb, patientId: string): CheckIn | null {
  return checkInsOf(db, patientId)[0] ?? null;
}

/** Primeira publicação de um plano do paciente (ISO com hora), ou null se nunca publicou. */
export function firstPublishedAt(db: MockDb, patientId: string): string | null {
  return coreFirstPublishedAt(db.plans.filter((p) => p.patientId === patientId));
}

/** Adesão nos últimos `days` dias (incluindo hoje), contando só a partir da primeira publicação. */
export function adherence(db: MockDb, patientId: string, days: number, now: Date = new Date()): Adherence {
  const firstAt = firstPublishedAt(db, patientId);
  const current = firstAt ? planSummary(db, patientId).current : null;
  return coreAdherence({
    checkIns: db.checkIns.filter((c) => c.patientId === patientId),
    firstPublishedAt: firstAt,
    mealTimes: current ? current.meals.map((m) => m.time) : [],
    days,
    now,
    tz: APP_TIME_ZONE,
  });
}

/** Observação mais recente nos últimos `days` dias (incluindo hoje), ou null. */
export function recentNote(db: MockDb, patientId: string, days: number, now: Date = new Date()): CheckIn | null {
  return coreRecentNote(checkInsOf(db, patientId), days, now, APP_TIME_ZONE);
}

/**
 * ok: tudo seguido; miss: nada seguido e algum "não segui"; part: demais com check-in.
 * before: dia sem registro antes da primeira publicação (neutro, não conta como "sem registro").
 */
export function dayStatus(db: MockDb, patientId: string, date: string, now: Date = new Date()): DayStatus {
  return coreDayStatus({
    date,
    checkIns: checkInsFor(db, patientId, date),
    firstPublishedAt: firstPublishedAt(db, patientId),
    now,
    tz: APP_TIME_ZONE,
  });
}

/** Quem precisa de atenção, um motivo por paciente, na ordem dos motivos. */
export function attentionList(db: MockDb, now: Date = new Date()): AttentionEntry[] {
  return coreAttentionList(
    db.patients.map((patient) => ({
      patient,
      active: patient.active,
      current: planSummary(db, patient.id).current,
      lastCheckInAt: lastCheckIn(db, patient.id)?.at ?? null,
      adherence7: adherence(db, patient.id, 7, now),
      firstPublishedAt: firstPublishedAt(db, patient.id),
      invite: patient.invite,
    })),
    { inactivityDays: db.settings.inactivityDays, now, tz: APP_TIME_ZONE },
  );
}

/** Check-ins e leituras de plano de hoje, mais recentes primeiro. */
export function todayActivity(db: MockDb, now: Date = new Date()): ActivityEntry[] {
  return coreTodayActivity({
    checkIns: db.checkIns,
    plans: db.plans,
    patients: new Map(db.patients.map((p) => [p.id, p])),
    now,
    tz: APP_TIME_ZONE,
  });
}
