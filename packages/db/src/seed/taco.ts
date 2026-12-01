import type { FoodNutrients, NewFood } from "../schema";

/**
 * Formato de data/taco-4a-edicao.json (gerado por scripts/convert-taco.py).
 * Marcadores da TACO: "Tr" traço, "NA" não aplicável, "*" em reavaliação, null não analisado.
 */
export type TacoValue = number | "Tr" | "NA" | "*" | null;

export type TacoFood = {
  code: number;
  name: string;
  group: string;
  values: Record<string, TacoValue>;
};

export type TacoFile = {
  source: { title: string; url: string; sha256: string };
  units: Record<string, string>;
  groups: string[];
  foods: TacoFood[];
};

/**
 * Converte um valor da TACO para número.
 * - "Tr" (traço) e "NA" (nutriente não ocorre no alimento) contam como 0.
 * - "*" (em reavaliação) e null (não analisado) viram null: não sabemos o valor.
 */
export function tacoValueToNumber(v: TacoValue | undefined): number | null {
  if (typeof v === "number") return v;
  if (v === "Tr" || v === "NA") return 0;
  return null;
}

/** chave em FoodNutrients -> chave no JSON da TACO */
const NUTRIENT_KEYS = {
  moisturePct: "moisture",
  energyKj: "energyKj",
  cholesterolMg: "cholesterol",
  ashG: "ash",
  calciumMg: "calcium",
  magnesiumMg: "magnesium",
  manganeseMg: "manganese",
  phosphorusMg: "phosphorus",
  ironMg: "iron",
  potassiumMg: "potassium",
  copperMg: "copper",
  zincMg: "zinc",
  retinolMcg: "retinol",
  reMcg: "re",
  raeMcg: "rae",
  thiamineMg: "thiamine",
  riboflavinMg: "riboflavin",
  pyridoxineMg: "pyridoxine",
  niacinMg: "niacin",
  vitaminCMg: "vitaminC",
} as const satisfies Record<keyof FoodNutrients, string>;

const round = (n: number, places: number) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

export function tacoFoodToRow(food: TacoFood): NewFood {
  const core = (key: string) => {
    const v = tacoValueToNumber(food.values[key]);
    return v === null ? null : round(v, 2);
  };

  const nutrients: FoodNutrients = {};
  for (const [dest, src] of Object.entries(NUTRIENT_KEYS) as [keyof FoodNutrients, string][]) {
    const v = tacoValueToNumber(food.values[src]);
    if (v !== null) nutrients[dest] = round(v, 4);
  }

  const energyKcal = core("energyKcal");

  return {
    name: food.name,
    category: food.group,
    source: "taco",
    // Sem energia conhecida o alimento não serve para contar calorias:
    // fica pendente até um nutricionista completar os valores.
    status: energyKcal === null ? "pending" : "approved",
    tacoCode: String(food.code),
    energyKcal,
    proteinG: core("protein"),
    carbsG: core("carbs"),
    fatG: core("fat"),
    fiberG: core("fiber"),
    sodiumMg: core("sodium"),
    nutrients,
  };
}
