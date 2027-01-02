/**
 * Nomes amigáveis e medidas caseiras de referência (owner_id nulo, visíveis a todos)
 * dos alimentos da TACO usados nos planos de exemplo e nos modelos prontos. Roda depois da TACO (pnpm db:seed).
 *
 * Idempotente: apaga e recria as medidas de referência desses alimentos. Os ids são
 * derivados do código TACO e da posição, então continuam os mesmos a cada execução
 * (rascunhos que guardam `measureId` não perdem a medida).
 */
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "../client";
import { foods, householdMeasures } from "../schema";

/** [rótulo, plural, gramas, conferida?]. Sem o 4º item = conferida. */
export type ReferenceMeasure = [label: string, plural: string, grams: number, reviewed?: boolean];
export type ReferenceFood = { friendly: string; friendlyPlural?: string; measures: ReferenceMeasure[] };

// Medidas com `false` ainda não foram conferidas (aparecem como "conferir").
export const REFERENCE_FOODS: Record<number, ReferenceFood> = {
  53: { friendly: "pão francês", friendlyPlural: "pães franceses", measures: [["unidade", "unidades", 50]] },
  488: { friendly: "ovo cozido", friendlyPlural: "ovos cozidos", measures: [["unidade", "unidades", 50]] },
  461: { friendly: "queijo minas", measures: [["fatia média", "fatias médias", 30]] },
  226: { friendly: "mamão papaia", measures: [["fatia média", "fatias médias", 150]] },
  3: { friendly: "arroz", measures: [["colher de sopa", "colheres de sopa", 25]] },
  40: { friendly: "macarrão", measures: [["xícara (cozido)", "xícaras (cozido)", 50, false]] },
  561: { friendly: "feijão", measures: [["concha média", "conchas médias", 100]] },
  410: { friendly: "frango grelhado", measures: [["filé médio", "filés médios", 120], ["filé pequeno", "filés pequenos", 80, false]] },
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
  377: { friendly: "patinho grelhado", measures: [["bife médio", "bifes médios", 100], ["bife pequeno", "bifes pequenos", 60, false]] },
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
  // Usados nos modelos prontos (default-templates.ts).
  64: { friendly: "abóbora cabotiá", measures: [["colher de servir", "colheres de servir", 50, false]] },
  70: { friendly: "abobrinha cozida", measures: [["colher de sopa", "colheres de sopa", 30, false]] },
  91: { friendly: "batata cozida", measures: [["colher de servir", "colheres de servir", 50, false]] },
  109: { friendly: "cenoura cozida", measures: [["colher de sopa", "colheres de sopa", 25, false]] },
  112: { friendly: "chuchu cozido", measures: [["colher de sopa", "colheres de sopa", 25, false]] },
  116: { friendly: "couve refogada", measures: [["colher de sopa", "colheres de sopa", 20, false]] },
  129: { friendly: "mandioca cozida", measures: [["pedaço médio", "pedaços médios", 50, false]] },
  207: { friendly: "kiwi", friendlyPlural: "kiwis", measures: [["unidade média", "unidades médias", 80, false]] },
  214: { friendly: "laranja", friendlyPlural: "laranjas", measures: [["unidade média", "unidades médias", 130, false]] },
  301: { friendly: "merluza assada", measures: [["filé médio", "filés médios", 100, false]] },
  326: { friendly: "carne moída", measures: [["colher de sopa", "colheres de sopa", 25, false]] },
  408: { friendly: "frango cozido", measures: [["filé médio", "filés médios", 100, false]] },
  449: { friendly: "iogurte desnatado", measures: [["pote", "potes", 170, false]] },
  456: { friendly: "leite em pó desnatado", measures: [["colher de sopa", "colheres de sopa", 10, false]] },
  459: { friendly: "leite em pó integral", measures: [["colher de sopa", "colheres de sopa", 10, false]] },
  469: { friendly: "ricota", measures: [["fatia média", "fatias médias", 30, false]] },
  582: { friendly: "bebida de soja natural", measures: [["copo", "copos", 200, false]] },
  588: { friendly: "castanha-de-caju", friendlyPlural: "castanhas-de-caju", measures: [["unidade", "unidades", 2.5, false]] },
  593: { friendly: "gergelim", measures: [["colher de sopa", "colheres de sopa", 10, false]] },
  594: { friendly: "linhaça", measures: [["colher de sopa", "colheres de sopa", 10, false]] },
};

export const REFERENCE_TACO_CODES = Object.keys(REFERENCE_FOODS).map(Number);

/** Id estável da medida de referência (uuid derivado do código TACO e da posição). */
export function referenceMeasureId(tacoCode: number, index: number): string {
  const h = createHash("sha256").update(`nutrindo:reference-measure:${tacoCode}:${index}`).digest("hex");
  const variant = ((parseInt(h.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function seedReferenceMeasures(db: Database): Promise<{ foods: number; measures: number }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: foods.id, tacoCode: foods.tacoCode })
      .from(foods)
      .where(inArray(foods.tacoCode, REFERENCE_TACO_CODES.map(String)));
    const idByCode = new Map(rows.map((r) => [Number(r.tacoCode), r.id]));
    const missing = REFERENCE_TACO_CODES.filter((code) => !idByCode.has(code));
    if (missing.length > 0) throw new Error(`Alimentos da TACO ausentes (rode a importação da TACO): ${missing.join(", ")}`);

    const foodIds = [...idByCode.values()];
    await tx.delete(householdMeasures).where(and(inArray(householdMeasures.foodId, foodIds), isNull(householdMeasures.ownerId)));

    let measures = 0;
    for (const code of REFERENCE_TACO_CODES) {
      const ref = REFERENCE_FOODS[code]!;
      const foodId = idByCode.get(code)!;
      await tx
        .update(foods)
        .set({ friendlyName: ref.friendly, friendlyPlural: ref.friendlyPlural ?? null })
        .where(eq(foods.id, foodId));
      await tx.insert(householdMeasures).values(
        ref.measures.map(([label, plural, grams, reviewed = true], i) => ({
          id: referenceMeasureId(code, i),
          foodId,
          ownerId: null,
          label,
          plural,
          grams,
          source: "pof" as const,
          reviewed,
        })),
      );
      measures += ref.measures.length;
    }
    return { foods: REFERENCE_TACO_CODES.length, measures };
  });
}
