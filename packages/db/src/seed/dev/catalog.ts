// Alimentos próprios, montagem de refeições e modelos do seed de desenvolvimento
// (adaptado de apps/web/src/lib/mock/seed/foods.ts e templates.ts).
import type { Food, HouseholdMeasure, Meal, MealOption, Nutrients, PlanItem, Substitution, Template } from "@nutrindo/core";
import type { SeedIds } from "./random";

export type OwnFoodKey = "legumes" | "whey" | "paoFermentacao" | "granola";

/** Referência de alimento: código TACO ou chave de alimento próprio. */
export type FoodRef = number | OwnFoodKey;

/** [alimento, quantidade, unidade, substituições] — unidade "m" = primeira medida caseira, "g" = gramas. */
export type ItemSpec = [food: FoodRef, quantity: number, unit?: "m" | "g", subs?: ItemSpec[]];

/** Converte valores informados numa quantidade de referência para 100 g. */
function per100(values: Nutrients, referenceGrams: number): Nutrients {
  const f = 100 / referenceGrams;
  const scale = (v: number | null) => (v == null ? null : v * f);
  return {
    kcal: scale(values.kcal),
    proteinG: scale(values.proteinG),
    carbsG: scale(values.carbsG),
    fatG: scale(values.fatG),
    fiberG: scale(values.fiberG),
  };
}

function ownMeasure(ids: SeedIds, label: string, plural: string, grams: number): HouseholdMeasure {
  return { id: ids.uuid(), label, plural, grams, source: "nutricionista", reviewed: true };
}

/** Alimentos próprios da nutricionista principal, cada um com medida própria. */
export function buildOwnFoods(ids: SeedIds, createdAt: string): Record<OwnFoodKey, Food> {
  return {
    legumes: {
      id: ids.uuid(),
      name: "Legumes no vapor",
      friendlyName: "legumes no vapor",
      source: "proprio",
      group: "Verduras, hortaliças e derivados",
      per100g: { kcal: 45, proteinG: 1.8, carbsG: 8, fatG: 0.4, fiberG: null },
      referenceGrams: 100,
      measures: [ownMeasure(ids, "prato raso", "pratos rasos", 150)],
      status: "ativo",
      createdAt,
    },
    whey: {
      id: ids.uuid(),
      name: "Whey protein concentrado (rótulo)",
      friendlyName: "whey protein",
      source: "proprio",
      group: null,
      per100g: per100({ kcal: 120, proteinG: 24, carbsG: 3, fatG: 1.5, fiberG: null }, 30),
      referenceGrams: 30,
      measures: [ownMeasure(ids, "dosador", "dosadores", 30)],
      status: "ativo",
      createdAt,
    },
    paoFermentacao: {
      id: ids.uuid(),
      name: "Pão de fermentação natural da padaria",
      friendlyName: "pão de fermentação natural",
      source: "proprio",
      group: "Cereais e derivados",
      per100g: per100({ kcal: 130, proteinG: 4.5, carbsG: 25, fatG: 1, fiberG: 2.5 }, 50),
      referenceGrams: 50,
      measures: [ownMeasure(ids, "fatia média", "fatias médias", 50)],
      status: "ativo",
      createdAt,
    },
    granola: {
      id: ids.uuid(),
      name: "Granola caseira sem açúcar",
      friendlyName: "granola caseira",
      source: "proprio",
      group: null,
      per100g: { kcal: null, proteinG: 10, carbsG: 60, fatG: 15, fiberG: 7 },
      referenceGrams: 100,
      measures: [ownMeasure(ids, "colher de sopa", "colheres de sopa", 10)],
      status: "ativo",
      createdAt,
    },
  };
}

export type SeedBuilders = ReturnType<typeof makeBuilders>;

/** Monta itens e refeições do seed calculando os gramas pela medida caseira. */
export function makeBuilders(tacoFoods: Map<number, Food>, ownFoods: Record<OwnFoodKey, Food>, local: SeedIds["local"]) {
  function food(ref: FoodRef): Food {
    const f = typeof ref === "number" ? tacoFoods.get(ref) : ownFoods[ref];
    if (!f) throw new Error(`Alimento do seed não encontrado: ${ref}`);
    return f;
  }

  function base([ref, quantity, unit = "m"]: ItemSpec): Substitution {
    const f = food(ref);
    const measure = unit === "m" ? f.measures[0] : undefined;
    return {
      id: local("it"),
      foodId: f.id,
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
      id: local("ml"),
      name,
      time,
      items: items.map(item),
      notes,
      options: options.map((o): MealOption => ({ id: local("op"), items: o.map(item), notes: "" })),
    };
  }

  /** Copia uma refeição com ids locais novos. */
  function cloneMeal(m: Meal): Meal {
    const cloneSub = (s: Substitution): Substitution => ({ ...s, id: local("it") });
    const cloneItem = (i: PlanItem): PlanItem => ({ ...cloneSub(i), substitutions: i.substitutions.map(cloneSub) });
    return {
      ...m,
      id: local("ml"),
      items: m.items.map(cloneItem),
      options: m.options.map((o) => ({ ...o, id: local("op"), items: o.items.map(cloneItem) })),
    };
  }

  return { item, meal, cloneMeal };
}

export const DEFAULT_GENERAL_NOTES =
  "Beba ao menos 2 litros de água ao longo do dia. Nos dias de treino, o lanche da tarde pode ser feito até 1 hora antes.";

/** Modelos da nutricionista principal: 4 de plano (nesta ordem) e 3 de refeição. */
export function buildTemplates(b: SeedBuilders, ids: SeedIds, createdAt: (daysAgo: number) => string): Template[] {
  const { meal } = b;
  const t = (kind: Template["kind"], name: string, description: string, meals: Meal[], daysAgo: number, generalNotes = ""): Template => ({
    id: ids.uuid(),
    kind,
    builtIn: false,
    name,
    description,
    meals,
    generalNotes,
    createdAt: createdAt(daysAgo),
  });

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
        meal("Lanche pré-treino", "16:00", [["whey", 1], [182, 1], [7, 2]]),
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
    t("refeicao", "Lanche pré-treino", "Até 1 hora antes do treino", [meal("Lanche pré-treino", "16:00", [[182, 1], [7, 2], ["whey", 1]])], 45),
    t(
      "refeicao",
      "Jantar leve",
      "Para quem janta tarde",
      [meal("Jantar", "19:30", [[410, 1], ["legumes", 1], [1, 3]], "Prefira temperos naturais.")],
      30,
    ),
  ];
}
