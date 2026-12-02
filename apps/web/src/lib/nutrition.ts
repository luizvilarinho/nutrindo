// Cálculo nutricional com dado ausente (null) e fibra.
// Não usa @nutrindo/core, que ainda não aceita ausente nem fibra (PRD §15).
import type { EnergyFormulaMethod, NutrientKey, Nutrients, Sex } from "./mock/types";

export const NUTRIENT_KEYS: NutrientKey[] = ["kcal", "proteinG", "carbsG", "fatG", "fiberG"];

export const NUTRIENT_LABELS: Record<NutrientKey, string> = {
  kcal: "Energia",
  proteinG: "Proteína",
  carbsG: "Carboidrato",
  fatG: "Gordura",
  fiberG: "Fibra",
};

/** Faixa ideal em relação à meta (±5%). */
export const GOAL_TOLERANCE = 0.05;

export function emptyNutrients(): Nutrients {
  return { kcal: null, proteinG: null, carbsG: null, fatG: null, fiberG: null };
}

/** Escala valores por 100 g para `grams`. Mantém `null`. */
export function scaleNutrients(per100g: Nutrients, grams: number): Nutrients {
  const out = emptyNutrients();
  for (const k of NUTRIENT_KEYS) {
    const v = per100g[k];
    out[k] = v == null ? null : (v * grams) / 100;
  }
  return out;
}

export type NutrientSum = {
  totals: Record<NutrientKey, number>;
  /** Nomes dos itens sem o dado, por nutriente. */
  missing: Record<NutrientKey, string[]>;
};

/** Soma ignorando ausentes e lista quem ficou de fora de cada total. */
export function sumNutrients(entries: { name: string; nutrients: Nutrients }[]): NutrientSum {
  const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
  const missing: Record<NutrientKey, string[]> = { kcal: [], proteinG: [], carbsG: [], fatG: [], fiberG: [] };
  for (const e of entries) {
    for (const k of NUTRIENT_KEYS) {
      const v = e.nutrients[k];
      if (v == null) {
        if (!missing[k].includes(e.name)) missing[k].push(e.name);
      } else {
        totals[k] += v;
      }
    }
  }
  return { totals, missing };
}

export function isPartial(missing: Record<NutrientKey, string[]>, key?: NutrientKey): boolean {
  if (key) return missing[key].length > 0;
  return NUTRIENT_KEYS.some((k) => missing[k].length > 0);
}

/** Junta duas somas (ex.: refeições → dia). */
export function mergeSums(sums: NutrientSum[]): NutrientSum {
  const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
  const missing: Record<NutrientKey, string[]> = { kcal: [], proteinG: [], carbsG: [], fatG: [], fiberG: [] };
  for (const s of sums) {
    for (const k of NUTRIENT_KEYS) {
      totals[k] += s.totals[k];
      for (const name of s.missing[k]) if (!missing[k].includes(name)) missing[k].push(name);
    }
  }
  return { totals, missing };
}

export type GoalComparison = {
  diff: number;
  /** Diferença em % da meta (negativa = abaixo). */
  pct: number;
  status: "na-faixa" | "abaixo" | "acima";
};

export function compareToGoal(value: number, goal: number): GoalComparison {
  const diff = value - goal;
  const pct = goal === 0 ? 0 : (diff / goal) * 100;
  const tol = GOAL_TOLERANCE * 100;
  // Meta zero (ex.: gordura em 100% deixa proteína e carboidrato em 0): qualquer valor acima dela está acima.
  const status = goal === 0 ? (value > 0 ? "acima" : "na-faixa") : Math.abs(pct) <= tol ? "na-faixa" : pct < 0 ? "abaixo" : "acima";
  return { diff, pct, status };
}

/** % das calorias dos macros (4/4/9 kcal por g), em relação à soma deles ou a `kcal`. */
export function macroPercents(
  m: { proteinG: number; carbsG: number; fatG: number },
  kcal?: number,
): { protein: number; carbs: number; fat: number } {
  const p = m.proteinG * 4;
  const c = m.carbsG * 4;
  const f = m.fatG * 9;
  const base = kcal ?? p + c + f;
  if (!base) return { protein: 0, carbs: 0, fat: 0 };
  return { protein: (p / base) * 100, carbs: (c / base) * 100, fat: (f / base) * 100 };
}

export function bmi(weightKg: number, heightM: number): number {
  return weightKg / (heightM * heightM);
}

/** Fatores de atividade sugeridos. */
export const ACTIVITY_FACTORS = [
  { value: 1.2, label: "Sedentário" },
  { value: 1.375, label: "Leve" },
  { value: 1.55, label: "Moderado" },
  { value: 1.725, label: "Intenso" },
  { value: 1.9, label: "Muito intenso" },
] as const;

export const ENERGY_FORMULA_LABELS: Record<EnergyFormulaMethod, string> = {
  mifflin: "Mifflin-St Jeor",
  harris1984: "Harris-Benedict revisada (1984)",
  harris1919: "Harris-Benedict original (1919)",
};

/**
 * Taxa metabólica basal (kcal/dia), sem arredondar.
 * Peso em kg, altura em metros (convertida para cm), idade em anos completos.
 */
export function bmrKcal(
  method: EnergyFormulaMethod,
  input: { sex: Sex; weightKg: number; heightM: number; ageYears: number },
): number {
  const p = input.weightKg;
  const a = input.heightM * 100;
  const i = input.ageYears;
  const male = input.sex === "M";
  switch (method) {
    case "mifflin":
      return 10 * p + 6.25 * a - 5 * i + (male ? 5 : -161);
    case "harris1984":
      return male ? 88.362 + 13.397 * p + 4.799 * a - 5.677 * i : 447.593 + 9.247 * p + 3.098 * a - 4.33 * i;
    case "harris1919":
      return male
        ? 66.473 + 13.7516 * p + 5.0033 * a - 6.755 * i
        : 655.0955 + 9.5634 * p + 1.8496 * a - 4.6756 * i;
  }
}

/** Gasto total e sugestão: GET = TMB × fator; sugestão = GET + ajuste. */
export function energyPlan(bmr: number, activityFactor: number, adjustmentKcal: number) {
  const tee = bmr * activityFactor;
  return { teeKcal: tee, suggestedKcal: tee + adjustmentKcal };
}
