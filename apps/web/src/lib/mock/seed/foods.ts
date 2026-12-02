import type { Food, HouseholdMeasure, Nutrients } from "../types";
import tacoFoods from "./taco-foods.json";

type TacoRow = {
  code: number;
  name: string;
  group: string;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
};

/** Citação obrigatória da TACO (packages/db/data/README.md). */
export const TACO_CITATION =
  "Fonte: TACO – Tabela Brasileira de Composição de Alimentos, 4ª edição revisada e ampliada. NEPA-UNICAMP, 2011.";

export const TACO_GROUPS: string[] = Array.from(new Set((tacoFoods as TacoRow[]).map((f) => f.group)));

type MeasureSeed = [label: string, plural: string, grams: number, reviewed?: boolean];
type Extra = { friendly: string; friendlyPlural?: string; measures: MeasureSeed[] };

// Nomes amigáveis e medidas caseiras dos alimentos usados nos planos de exemplo.
// Medidas com `false` ainda não foram conferidas (aparecem como "conferir").
const EXTRAS: Record<number, Extra> = {
  53: { friendly: "pão francês", friendlyPlural: "pães franceses", measures: [["unidade", "unidades", 50]] },
  488: { friendly: "ovo cozido", friendlyPlural: "ovos cozidos", measures: [["unidade", "unidades", 50]] },
  461: { friendly: "queijo minas", measures: [["fatia média", "fatias médias", 30]] },
  226: { friendly: "mamão papaia", measures: [["fatia média", "fatias médias", 150]] },
  3: { friendly: "arroz", measures: [["colher de sopa", "colheres de sopa", 25]] },
  40: { friendly: "macarrão", measures: [["xícara (cozido)", "xícaras (cozido)", 50, false]] },
  561: { friendly: "feijão", measures: [["concha média", "conchas médias", 100]] },
  410: { friendly: "frango grelhado", measures: [["filé médio", "filés médios", 120]] },
  78: { friendly: "salada de alface", measures: [["prato raso", "pratos rasos", 50]] },
  260: { friendly: "azeite", measures: [["colher de chá", "colheres de chá", 5]] },
  448: { friendly: "iogurte natural", measures: [["pote", "potes", 170]] },
  182: { friendly: "banana prata", friendlyPlural: "bananas prata", measures: [["unidade média", "unidades médias", 100]] },
  7: { friendly: "aveia", measures: [["colher de sopa", "colheres de sopa", 10, false]] },
  318: { friendly: "sardinha assada", friendlyPlural: "sardinhas assadas", measures: [["unidade", "unidades", 50]] },
  1: { friendly: "arroz integral", measures: [["colher de sopa", "colheres de sopa", 25]] },
  551: { friendly: "tapioca com manteiga", friendlyPlural: "tapiocas com manteiga", measures: [["unidade", "unidades", 80, false]] },
  88: { friendly: "batata-doce", measures: [["colher de servir", "colheres de servir", 50]] },
  52: { friendly: "pão integral", measures: [["fatia", "fatias", 25]] },
  377: { friendly: "patinho grelhado", measures: [["bife médio", "bifes médios", 100]] },
  100: { friendly: "brócolis", measures: [["ramo", "ramos", 20]] },
  567: { friendly: "feijão preto", measures: [["concha média", "conchas médias", 100]] },
  577: { friendly: "lentilha", measures: [["concha média", "conchas médias", 100]] },
  584: { friendly: "tofu", measures: [["fatia", "fatias", 40]] },
  163: { friendly: "abacate", measures: [["colher de sopa", "colheres de sopa", 30]] },
  222: { friendly: "maçã", friendlyPlural: "maçãs", measures: [["unidade média", "unidades médias", 130]] },
  239: { friendly: "morango", friendlyPlural: "morangos", measures: [["unidade", "unidades", 12]] },
  589: { friendly: "castanha-do-pará", friendlyPlural: "castanhas-do-pará", measures: [["unidade", "unidades", 4]] },
  157: { friendly: "tomate", friendlyPlural: "tomates", measures: [["unidade média", "unidades médias", 100]] },
  533: { friendly: "cuscuz de milho", measures: [["pedaço médio", "pedaços médios", 100]] },
  317: { friendly: "salmão grelhado", measures: [["posta média", "postas médias", 120]] },
  468: { friendly: "requeijão", measures: [["colher de sopa", "colheres de sopa", 30]] },
};

export const OWN_FOOD_IDS = {
  legumes: "own-legumes",
  whey: "own-whey",
  paoFermentacao: "own-pao-fermentacao",
  granola: "own-granola",
} as const;

export function tacoId(code: number): string {
  return `taco-${code}`;
}

function measures(foodId: string, list: MeasureSeed[], source: HouseholdMeasure["source"]): HouseholdMeasure[] {
  return list.map(([label, plural, grams, reviewed = true], i) => ({
    id: `${foodId}-m${i + 1}`,
    label,
    plural,
    grams,
    source,
    reviewed,
  }));
}

/** Converte valores informados numa quantidade de referência para 100 g. */
function per100(values: Nutrients, referenceGrams: number): Nutrients {
  const f = 100 / referenceGrams;
  return {
    kcal: values.kcal == null ? null : values.kcal * f,
    proteinG: values.proteinG == null ? null : values.proteinG * f,
    carbsG: values.carbsG == null ? null : values.carbsG * f,
    fatG: values.fatG == null ? null : values.fatG * f,
    fiberG: values.fiberG == null ? null : values.fiberG * f,
  };
}

export function buildTacoFoods(): Food[] {
  return (tacoFoods as TacoRow[]).map((row) => {
    const id = tacoId(row.code);
    const extra = EXTRAS[row.code];
    return {
      id,
      name: row.name,
      friendlyName: extra?.friendly,
      friendlyPlural: extra?.friendlyPlural,
      source: "taco",
      tacoCode: row.code,
      group: row.group,
      per100g: { kcal: row.kcal, proteinG: row.proteinG, carbsG: row.carbsG, fatG: row.fatG, fiberG: row.fiberG },
      measures: extra ? measures(id, extra.measures, "pof") : [],
      status: row.kcal == null ? "pendente" : "ativo",
    };
  });
}

export function buildOwnFoods(createdAt: string): Food[] {
  return [
    {
      id: OWN_FOOD_IDS.legumes,
      name: "Legumes no vapor",
      friendlyName: "legumes no vapor",
      source: "proprio",
      group: "Verduras, hortaliças e derivados",
      per100g: { kcal: 45, proteinG: 1.8, carbsG: 8, fatG: 0.4, fiberG: null },
      referenceGrams: 100,
      measures: measures(OWN_FOOD_IDS.legumes, [["prato raso", "pratos rasos", 150]], "nutricionista"),
      status: "ativo",
      createdAt,
    },
    {
      id: OWN_FOOD_IDS.whey,
      name: "Whey protein concentrado (rótulo)",
      friendlyName: "whey protein",
      source: "proprio",
      group: null,
      per100g: per100({ kcal: 120, proteinG: 24, carbsG: 3, fatG: 1.5, fiberG: null }, 30),
      referenceGrams: 30,
      measures: measures(OWN_FOOD_IDS.whey, [["dosador", "dosadores", 30]], "nutricionista"),
      status: "ativo",
      createdAt,
    },
    {
      id: OWN_FOOD_IDS.paoFermentacao,
      name: "Pão de fermentação natural da padaria",
      friendlyName: "pão de fermentação natural",
      source: "proprio",
      group: "Cereais e derivados",
      per100g: per100({ kcal: 130, proteinG: 4.5, carbsG: 25, fatG: 1, fiberG: 2.5 }, 50),
      referenceGrams: 50,
      measures: measures(OWN_FOOD_IDS.paoFermentacao, [["fatia média", "fatias médias", 50]], "nutricionista"),
      status: "ativo",
      createdAt,
    },
    {
      id: OWN_FOOD_IDS.granola,
      name: "Granola caseira sem açúcar",
      friendlyName: "granola caseira",
      source: "proprio",
      group: null,
      per100g: { kcal: null, proteinG: 10, carbsG: 60, fatG: 15, fiberG: 7 },
      referenceGrams: 100,
      measures: measures(OWN_FOOD_IDS.granola, [["colher de sopa", "colheres de sopa", 10]], "nutricionista"),
      status: "ativo",
      createdAt,
    },
  ];
}
