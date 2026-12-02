import type { Food, Meal, MealOption, PlanItem, Substitution, Template } from "../types";
import { OWN_FOOD_IDS, tacoId } from "./foods";
import { sid } from "./random";

/** Referência de alimento: código TACO ou id de alimento próprio. */
export type FoodRef = number | string;

/** [alimento, quantidade, unidade] — unidade "m" = primeira medida caseira, "g" = gramas. */
export type ItemSpec = [food: FoodRef, quantity: number, unit?: "m" | "g", subs?: ItemSpec[]];

export type SeedBuilders = ReturnType<typeof makeBuilders>;

/** Monta itens e refeições do seed calculando os gramas pela medida caseira. */
export function makeBuilders(foods: Food[]) {
  const byId = new Map(foods.map((f) => [f.id, f]));

  function base([ref, quantity, unit = "m"]: ItemSpec): Substitution {
    const foodId = typeof ref === "number" ? tacoId(ref) : ref;
    const food = byId.get(foodId);
    if (!food) throw new Error(`Alimento do seed não encontrado: ${foodId}`);
    const measure = unit === "m" ? food.measures[0] : undefined;
    return {
      id: sid("it"),
      foodId,
      quantity,
      measureId: measure?.id ?? null,
      grams: measure ? quantity * measure.grams : quantity,
    };
  }

  function item(spec: ItemSpec): PlanItem {
    return { ...base(spec), substitutions: (spec[3] ?? []).map(base) };
  }

  function meal(name: string, time: string, items: ItemSpec[], notes = "", options: ItemSpec[][] = []): Meal {
    return {
      id: sid("ml"),
      name,
      time,
      items: items.map(item),
      notes,
      options: options.map((o): MealOption => ({ id: sid("op"), items: o.map(item), notes: "" })),
    };
  }

  return { item, meal };
}

/** Copia uma refeição com ids novos do seed. */
export function cloneMealSeed(meal: Meal): Meal {
  const cloneSub = (s: Substitution): Substitution => ({ ...s, id: sid("it") });
  const cloneItem = (i: PlanItem): PlanItem => ({ ...cloneSub(i), substitutions: i.substitutions.map(cloneSub) });
  return {
    ...meal,
    id: sid("ml"),
    items: meal.items.map(cloneItem),
    options: meal.options.map((o) => ({ ...o, id: sid("op"), items: o.items.map(cloneItem) })),
  };
}

export const DEFAULT_GENERAL_NOTES =
  "Beba ao menos 2 litros de água ao longo do dia. Nos dias de treino, o lanche da tarde pode ser feito até 1 hora antes.";

export function buildTemplates(b: SeedBuilders, createdAt: (daysAgo: number) => string): Template[] {
  const { meal } = b;
  const t = (
    kind: Template["kind"],
    name: string,
    description: string,
    meals: Meal[],
    daysAgo: number,
    generalNotes = "",
  ): Template => ({ id: sid("tpl"), kind, name, description, meals, generalNotes, createdAt: createdAt(daysAgo) });

  return [
    t(
      "plano",
      "Emagrecimento 1.600 kcal",
      "4 refeições, déficit moderado, foco em proteína magra",
      [
        meal("Café da manhã", "07:00", [[52, 2], [488, 1], [226, 1]]),
        meal("Almoço", "12:30", [[1, 4], [561, 1], [410, 1], [78, 1], [260, 1]]),
        meal("Lanche da tarde", "16:00", [[448, 1], [239, 8]]),
        meal("Jantar", "19:30", [[377, 1], [88, 2], [100, 4]]),
      ],
      60,
      DEFAULT_GENERAL_NOTES,
    ),
    t(
      "plano",
      "Hipertrofia 2.800 kcal",
      "5 refeições, para quem treina à tarde",
      [
        meal("Café da manhã", "07:00", [[53, 2], [488, 3], [182, 1], [7, 3]]),
        meal("Almoço", "12:30", [[3, 8], [561, 1], [377, 1.5], [100, 3], [260, 2]]),
        meal("Lanche pré-treino", "16:00", [[OWN_FOOD_IDS.whey, 1], [182, 1], [7, 2]]),
        meal("Jantar", "19:30", [[3, 6], [410, 1.5], [567, 1]]),
        meal("Ceia", "22:00", [[448, 1], [589, 3]]),
      ],
      55,
      "Distribua a água ao longo do dia e aumente nos dias de treino.",
    ),
    t(
      "plano",
      "Sem lactose 1.800 kcal",
      "Sem leite e derivados, 4 refeições",
      [
        meal("Café da manhã", "07:30", [[533, 1], [488, 2], [222, 1]]),
        meal("Almoço", "12:30", [[3, 5], [577, 1], [317, 1], [157, 1], [260, 1]]),
        meal("Lanche da tarde", "16:00", [[182, 1], [589, 3]]),
        meal("Jantar", "19:30", [[410, 1], [88, 3], [100, 4]]),
      ],
      40,
    ),
    t(
      "plano",
      "Vegetariano 2.000 kcal",
      "Ovolactovegetariano, 4 refeições",
      [
        meal("Café da manhã", "07:00", [[52, 2], [163, 2], [488, 2], [239, 6]]),
        meal("Almoço", "12:30", [[1, 5], [567, 1], [584, 3], [157, 1], [260, 1]]),
        meal("Lanche da tarde", "16:00", [[448, 1], [7, 2], [182, 1]]),
        meal("Jantar", "19:30", [[577, 1], [3, 4], [100, 4], [488, 1]]),
      ],
      20,
    ),
    t("refeicao", "Café da manhã prático", "Pronto em 5 minutos", [meal("Café da manhã", "07:00", [[53, 1], [461, 1], [226, 1]])], 50),
    t("refeicao", "Lanche pré-treino", "Até 1 hora antes do treino", [meal("Lanche pré-treino", "16:00", [[182, 1], [7, 2], [OWN_FOOD_IDS.whey, 1]])], 45),
    t(
      "refeicao",
      "Jantar leve",
      "Para quem janta tarde",
      [meal("Jantar", "19:30", [[410, 1], [OWN_FOOD_IDS.legumes, 1], [1, 3]], "Prefira temperos naturais.")],
      30,
    ),
  ];
}
