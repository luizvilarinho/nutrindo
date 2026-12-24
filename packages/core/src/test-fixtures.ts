// Dados de teste compartilhados pelos testes do core (não exportados pelo pacote).
import type { Adherence } from "./adherence";
import type { Food, Meal, Plan, PlanItem } from "./domain";

export const arroz: Food = {
  id: "f-arroz",
  name: "Arroz, tipo 1, cozido",
  friendlyName: "arroz",
  source: "taco",
  group: "Cereais e derivados",
  per100g: { kcal: 128, proteinG: 2.5, carbsG: 28.1, fatG: 0.2, fiberG: 1.6 },
  measures: [{ id: "m-colher", label: "colher de sopa", plural: "colheres de sopa", grams: 25, source: "pof", reviewed: true }],
  status: "ativo",
};

export const ovo: Food = {
  id: "f-ovo",
  name: "Ovo, de galinha, inteiro, cozido",
  friendlyName: "ovo cozido",
  friendlyPlural: "ovos cozidos",
  source: "taco",
  group: "Ovos e derivados",
  per100g: { kcal: 146, proteinG: 13.3, carbsG: 0.6, fatG: 9.5, fiberG: 0 },
  measures: [{ id: "m-ovo", label: "unidade", plural: "unidades", grams: 50, source: "pof", reviewed: true }],
  status: "ativo",
};

export const aveia: Food = {
  id: "f-aveia",
  name: "Aveia, flocos, crua",
  friendlyName: "aveia",
  source: "taco",
  group: "Cereais e derivados",
  per100g: { kcal: 394, proteinG: 13.9, carbsG: 66.6, fatG: 8.5, fiberG: 9.1 },
  measures: [{ id: "m-aveia", label: "colher de sopa", plural: "colheres de sopa", grams: 10, source: "pof", reviewed: false }],
  status: "ativo",
};

/** Alimento próprio sem fibra informada. */
export const legumes: Food = {
  id: "f-legumes",
  name: "Legumes no vapor",
  source: "proprio",
  group: null,
  per100g: { kcal: 40, proteinG: 2, carbsG: 7, fatG: 0.5, fiberG: null },
  measures: [],
  status: "ativo",
};

export function foodMap(...foods: Food[]): Map<string, Food> {
  return new Map(foods.map((f) => [f.id, f]));
}

export function item(id: string, food: Food, grams: number, measureId: string | null = null, quantity = grams): PlanItem {
  return { id, foodId: food.id, quantity, measureId, grams, substitutions: [] };
}

export function meal(id: string, items: PlanItem[], time = "12:00", name = `Refeição ${id}`): Meal {
  return { id, name, time, items, notes: "", options: [] };
}

export function plan(meals: Meal[], extra: Partial<Plan> = {}): Plan {
  return {
    id: "pl-1",
    patientId: "p-1",
    title: "Plano",
    status: "rascunho",
    goal: null,
    meals,
    generalNotes: "",
    createdAt: "2026-11-01T12:00:00.000Z",
    updatedAt: "2026-11-01T12:00:00.000Z",
    publishedAt: null,
    archivedAt: null,
    endsOn: null,
    firstOpenedAt: null,
    basedOn: null,
    ...extra,
  };
}

export function adherenceOf(values: Partial<Adherence> = {}): Adherence {
  return {
    since: "2026-11-25",
    sinceFirstPlan: false,
    totalDays: 7,
    daysWithCheckIn: 0,
    expected: 0,
    checkIns: 0,
    followed: 0,
    partial: 0,
    missed: 0,
    coverage: null,
    followedPct: null,
    ...values,
  };
}
