// Planos do seed de desenvolvimento (adaptado de apps/web/src/lib/mock/seed/plans.ts).
import { freezeMeals, type DietDay, type Food, type Meal, type Plan, type PlanGoal, type Template } from "@nutrindo/core";
import { DEFAULT_GENERAL_NOTES, type SeedBuilders } from "./catalog";
import type { DevPatient } from "./patients";
import type { SeedClock, SeedIds } from "./random";

/** De onde vêm as refeições de um plano do seed (número = modelo de plano da principal). */
export type MealSource = "marina-nov" | "marina-dez" | "marina-out" | "lucas" | "lucas-draft" | "helena-draft" | "nutri2" | number;

export type PlanScenario = {
  current?: { source: MealSource; title: string; publishedDaysAgo: number; openedAt: string | null; endsInDays?: number };
  draft?: { source: MealSource; title: string; editedAt: string };
  archived?: { source: MealSource; title: string; publishedDaysAgo: number; archivedDaysAgo: number }[];
  /** Fração de check-ins "segui". */
  adherence?: number;
  /** Chance de cada refeição ter check-in num dia. */
  checkinRate?: number;
  /** Sem check-ins nos últimos N dias (último foi há N dias). */
  lastCheckInDaysAgo?: number;
};

/** Ciclo de carboidratos da Marina: duas dietas na semana, domingo livre. */
const CYCLE_DAYS: DietDay[] = [
  { id: "dt-proteica", name: "Proteica", weekdays: [0, 1, 3, 4] },
  { id: "dt-carboidrato", name: "Carboidrato", weekdays: [2, 5] },
];

function cycleMeals(b: SeedBuilders): Meal[] {
  const { meal } = b;
  const protein = [
    meal("Café da manhã", "07:00", [[488, 3], [461, 1], [226, 1]]),
    meal("Almoço", "12:30", [[3, 3], [561, 0.5], [410, 1.5, "m", [[377, 1.5]]], [78, 1], [260, 1]], "Monte o prato começando pela salada."),
    meal("Lanche da tarde", "16:00", [[448, 1], [461, 1], [589, 3]]),
    meal("Jantar", "19:30", [[318, 3], [488, 1], [100, 4], ["legumes", 1]]),
  ];
  const carbs = [
    meal("Café da manhã", "07:00", [[53, 2], [488, 1], [182, 1], [7, 2]]),
    meal("Almoço", "12:30", [[3, 6, "m", [[88, 5]]], [561, 1], [410, 1], [78, 1], [260, 1]]),
    meal("Lanche pré-treino", "16:00", [[448, 1], [182, 1], [7, 3]]),
    meal("Jantar", "19:30", [[88, 4], [377, 1], ["legumes", 1]]),
  ];
  return [...protein.map((m) => ({ ...m, dayId: CYCLE_DAYS[0]!.id })), ...carbs.map((m) => ({ ...m, dayId: CYCLE_DAYS[1]!.id }))];
}

function studyMeals(b: SeedBuilders, variant: "dez" | "out"): Meal[] {
  const { meal } = b;
  return [
    meal("Café da manhã", "07:00", [[53, variant === "out" ? 2 : 1], [488, 2], [461, 1], [226, 1]]),
    meal("Almoço", "12:30", [[3, 6], [561, 1], [410, 1], [78, 1], [260, 1]]),
    meal("Lanche da tarde", "16:00", [[448, 1], [182, 1], [7, 2]]),
    meal("Jantar", "19:30", variant === "out" ? [[318, 2], [1, 4], [78, 1]] : [[318, 2], [1, 4], ["legumes", 1]]),
  ];
}

function planTemplate(templates: Template[], index: number): Template {
  const list = templates.filter((t) => t.kind === "plano");
  const t = list[index % list.length];
  if (!t) throw new Error("Modelo de plano do seed não encontrado");
  return t;
}

function mealsFor(source: MealSource, b: SeedBuilders, templates: Template[]): Meal[] {
  if (source === "marina-nov") return cycleMeals(b);
  if (source === "marina-dez") return studyMeals(b, "dez");
  if (source === "marina-out") return studyMeals(b, "out");
  if (source === "nutri2") {
    return [
      b.meal("Café da manhã", "07:30", [[53, 1], [461, 1], [226, 1]]),
      b.meal("Almoço", "12:00", [[3, 4], [561, 1], [410, 1], [78, 1]]),
      b.meal("Jantar", "19:00", [[1, 3], [318, 2], [100, 3]]),
    ];
  }
  if (source === "lucas" || source === "lucas-draft") {
    const meals = planTemplate(templates, 1).meals.map(b.cloneMeal);
    if (source === "lucas") {
      // Substituição por item no café e opção de refeição inteira no almoço.
      meals[0] = b.meal("Café da manhã", "07:00", [[53, 2, "m", [[551, 1]]], [488, 3], [182, 1], [7, 3]]);
      meals[1] = b.meal("Almoço", "12:30", [[3, 8], [561, 1], [377, 1.5], [100, 3], [260, 2]], "", [[[40, 2], [377, 1.5], [100, 3]]]);
    } else {
      meals[2] = b.meal("Lanche pré-treino", "16:00", [["whey", 1], [182, 2], [7, 3]]);
    }
    return meals;
  }
  if (source === "helena-draft") {
    const meals = planTemplate(templates, 2).meals.map(b.cloneMeal);
    meals[2] = b.meal("Lanche da tarde", "16:00", [[448, 1], ["granola", 3], [239, 6]]);
    return meals;
  }
  return planTemplate(templates, source).meals.map(b.cloneMeal);
}

function notesFor(source: MealSource, templates: Template[]): string {
  return typeof source === "number" ? planTemplate(templates, source).generalNotes : DEFAULT_GENERAL_NOTES;
}

/** Cópia da meta do paciente válida na data de criação do plano. */
function goalAt(patient: DevPatient, createdAt: string): PlanGoal | null {
  const g = [...patient.goals].reverse().find((x) => x.createdAt <= createdAt) ?? null;
  if (!g) return null;
  const { id, patientId: _patientId, ...values } = g;
  return { ...values, createdAt, inheritedFromGoalId: id, editedInPlan: false };
}

export function buildPlansFor(
  patient: DevPatient,
  scenario: PlanScenario,
  ctx: { b: SeedBuilders; templates: Template[]; foods: Map<string, Food>; clock: SeedClock; ids: SeedIds },
): Plan[] {
  const { b, templates, foods, clock, ids } = ctx;
  const plans: Plan[] = [];
  const basedOn = (source: MealSource): Plan["basedOn"] =>
    typeof source === "number" ? { kind: "modelo", name: planTemplate(templates, source).name } : null;

  for (const a of scenario.archived ?? []) {
    const publishedAt = clock.at(a.publishedDaysAgo, "10:00");
    const createdAt = clock.at(a.publishedDaysAgo + 1, "15:00");
    plans.push({
      id: ids.uuid(),
      patientId: patient.id,
      title: a.title,
      status: "arquivado",
      goal: goalAt(patient, createdAt),
      meals: freezeMeals(foods, mealsFor(a.source, b, templates)),
      generalNotes: notesFor(a.source, templates),
      createdAt,
      updatedAt: publishedAt,
      publishedAt,
      archivedAt: clock.at(a.archivedDaysAgo, "10:00"),
      endsOn: null,
      firstOpenedAt: clock.at(a.publishedDaysAgo, "20:00"),
      basedOn: basedOn(a.source),
    });
  }
  if (scenario.current) {
    const c = scenario.current;
    const publishedAt = clock.at(c.publishedDaysAgo, "10:00");
    const createdAt = clock.at(c.publishedDaysAgo + 1, "15:00");
    plans.push({
      id: ids.uuid(),
      patientId: patient.id,
      title: c.title,
      status: "publicado",
      goal: goalAt(patient, createdAt),
      ...(c.source === "marina-nov" ? { days: CYCLE_DAYS } : {}),
      meals: freezeMeals(foods, mealsFor(c.source, b, templates)),
      generalNotes: notesFor(c.source, templates),
      createdAt,
      updatedAt: publishedAt,
      publishedAt,
      archivedAt: null,
      endsOn: c.endsInDays === undefined ? null : clock.date(-c.endsInDays),
      firstOpenedAt: c.openedAt,
      basedOn: basedOn(c.source),
    });
  }
  if (scenario.draft) {
    const d = scenario.draft;
    plans.push({
      id: ids.uuid(),
      patientId: patient.id,
      title: d.title,
      status: "rascunho",
      goal: goalAt(patient, d.editedAt),
      meals: mealsFor(d.source, b, templates),
      generalNotes: notesFor(d.source, templates),
      createdAt: d.editedAt,
      updatedAt: d.editedAt,
      publishedAt: null,
      archivedAt: null,
      endsOn: null,
      firstOpenedAt: null,
      basedOn: basedOn(d.source),
    });
  }
  return plans;
}
