// Textos e cálculos de apresentação do construtor e do PDF.
import { fmtNumber } from "@/lib/format";
import type { Meal, NutrientKey, ResolvedPlan } from "@nutrindo/core";

/** "+12 kcal", "−7,2 g", "0 kcal". */
export function signed(n: number, unit: string, decimals = 0): string {
  const factor = 10 ** decimals;
  const r = Math.round(n * factor) / factor;
  if (r === 0) return `0 ${unit}`;
  return `${r > 0 ? "+" : "−"}${fmtNumber(Math.abs(r), decimals)} ${unit}`;
}

const NAME: Record<NutrientKey, string> = {
  kcal: "energia",
  proteinG: "proteína",
  carbsG: "carboidrato",
  fatG: "gordura",
  fiberG: "fibra",
};

const INFORMED: Record<NutrientKey, string> = {
  kcal: "informada",
  proteinG: "informada",
  carbsG: "informado",
  fatG: "informada",
  fiberG: "informada",
};

export function nutrientName(key: NutrientKey): string {
  return NAME[key];
}

function joinPt(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}`;
}

/** "sem fibra informada", "sem energia e fibra informados". */
export function missingText(keys: NutrientKey[]): string {
  if (keys.length === 1) return `sem ${NAME[keys[0]]} ${INFORMED[keys[0]]}`;
  return `sem ${joinPt(keys.map((k) => NAME[k]))} informados`;
}

/** "Total de fibra incompleto: Legumes no vapor não tem fibra informada." */
export function partialText(key: NutrientKey, names: string[]): string {
  const verb = names.length > 1 ? "não têm" : "não tem";
  return `Total de ${NAME[key]} incompleto: ${joinPt(names)} ${verb} ${NAME[key]} ${INFORMED[key]}.`;
}

/** Nomes dos itens com quantidade inválida (somam como ausentes até serem corrigidos). */
export function invalidNames(resolved: ResolvedPlan): string[] {
  return Array.from(new Set(resolved.meals.flatMap((m) => m.items.filter((i) => i.invalid).map((i) => i.name))));
}

/** Refeição sem nenhum alimento (nem na Opção 1, nem nas outras opções). */
export function isEmptyMeal(meal: Meal): boolean {
  return meal.items.length === 0 && meal.options.every((o) => o.items.length === 0);
}
