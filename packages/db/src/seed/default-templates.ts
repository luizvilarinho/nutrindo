/**
 * Modelos prontos do Nutrindo: planos sem dono, visíveis a toda nutricionista. Ela usa (cria uma cópia), mas não
 * edita nem exclui. As quantidades vêm em medidas caseiras de reference-measures.ts e os alimentos, pelo código TACO
 * (o id do alimento muda de um banco para outro).
 *
 * `pnpm db:seed:templates` grava. Idempotente: os ids são fixos, então rodar de novo atualiza o conteúdo, e o modelo
 * que sair desta lista é apagado. Planos já criados não mudam: são cópias.
 *
 * O conteúdo precisa da revisão de um nutricionista antes de ir para produção.
 */
import { createHash } from "node:crypto";
import { templateContentSchema, type DraftContent } from "@nutrindo/core";
import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { Database } from "../client";
import { foods, householdMeasures, templates } from "../schema";
import { REFERENCE_FOODS, referenceMeasureId } from "./reference-measures";

/** [código TACO, quantidade, posição da medida em REFERENCE_FOODS (padrão 0)]. */
type DefaultItem = [tacoCode: number, quantity: number, measure?: number];
type DefaultMeal = { name: string; time: string; items: DefaultItem[] };
export type DefaultTemplate = {
  /** Fixo: dele sai o id do modelo. */
  key: string;
  name: string;
  /** Para a nutricionista (até 140 caracteres): a quem serve e o que conferir. */
  description: string;
  /** Energia do nome, em kcal. */
  kcal: number;
  /** Orientações gerais: o paciente lê. */
  generalNotes: string;
  meals: DefaultMeal[];
};

const WATER = "Beba água ao longo do dia.";

export const DEFAULT_TEMPLATES: DefaultTemplate[] = [
  {
    key: "equilibrado-1500",
    name: "Equilibrado 1.500 kcal",
    description: "Alimentação variada, com arroz e feijão no almoço. Ponto de partida: ajuste à meta.",
    kcal: 1500,
    generalNotes: `${WATER} Varie as frutas, as verduras e os legumes durante a semana.`,
    meals: [
      { name: "Café da manhã", time: "07:00", items: [[53, 1], [488, 1], [226, 1]] },
      { name: "Lanche da manhã", time: "10:00", items: [[182, 1]] },
      { name: "Almoço", time: "12:30", items: [[3, 5], [561, 1], [410, 1, 1], [78, 1], [157, 0.5], [109, 2], [260, 1]] },
      { name: "Lanche da tarde", time: "16:00", items: [[448, 1], [7, 2], [239, 5]] },
      { name: "Jantar", time: "19:30", items: [[88, 3], [377, 1, 1], [100, 4], [116, 2], [260, 1]] },
      { name: "Ceia", time: "21:30", items: [[448, 1]] },
    ],
  },
  {
    key: "equilibrado-1800",
    name: "Equilibrado 1.800 kcal",
    description: "Alimentação variada, com arroz e feijão no almoço e no jantar. Ponto de partida: ajuste à meta.",
    kcal: 1800,
    generalNotes: `${WATER} Varie as frutas, as verduras e os legumes durante a semana.`,
    meals: [
      { name: "Café da manhã", time: "07:00", items: [[53, 1], [488, 1], [461, 1], [226, 1]] },
      { name: "Lanche da manhã", time: "10:00", items: [[182, 1], [589, 2]] },
      { name: "Almoço", time: "12:30", items: [[3, 6], [561, 1], [410, 1, 1], [78, 1], [157, 0.5], [109, 2], [260, 1.5], [214, 1]] },
      { name: "Lanche da tarde", time: "16:00", items: [[448, 1], [7, 3], [239, 5]] },
      { name: "Jantar", time: "19:30", items: [[3, 4], [561, 1], [377, 1, 1], [100, 4], [260, 1]] },
      { name: "Ceia", time: "21:30", items: [[222, 1]] },
    ],
  },
  {
    key: "equilibrado-2200",
    name: "Equilibrado 2.200 kcal",
    description: "Alimentação variada, com arroz e feijão no almoço e no jantar. Ponto de partida: ajuste à meta.",
    kcal: 2200,
    generalNotes: `${WATER} Varie as frutas, as verduras e os legumes durante a semana.`,
    meals: [
      { name: "Café da manhã", time: "07:00", items: [[53, 1], [488, 1], [461, 1], [226, 1]] },
      { name: "Lanche da manhã", time: "10:00", items: [[182, 1], [589, 3], [448, 1]] },
      { name: "Almoço", time: "12:30", items: [[3, 8], [561, 1.5], [410, 1, 1], [78, 1], [157, 0.5], [109, 2], [260, 1.5], [214, 1]] },
      { name: "Lanche da tarde", time: "16:00", items: [[53, 1], [461, 1], [222, 1]] },
      { name: "Jantar", time: "19:30", items: [[3, 5], [561, 1], [377, 1, 1], [100, 4], [260, 1]] },
      { name: "Ceia", time: "21:30", items: [[448, 1], [7, 2]] },
    ],
  },
  {
    key: "mais-proteina-porcoes-menores",
    name: "Mais proteína, porções menores 1.400 kcal",
    description: "Para pouco apetite, como no uso de canetas (GLP-1). Energia baixa, sobretudo para homens. Avalie a função renal.",
    kcal: 1400,
    generalNotes: `Coma devagar e comece pela proteína do prato. ${WATER} Avise se tiver náusea, vômito ou prisão de ventre, ou se não conseguir fazer as refeições.`,
    meals: [
      { name: "Café da manhã", time: "07:30", items: [[488, 2], [52, 1], [226, 0.5]] },
      { name: "Lanche da manhã", time: "10:00", items: [[449, 1], [456, 2], [239, 5]] },
      { name: "Almoço", time: "12:30", items: [[410, 1, 1], [3, 3], [561, 0.5], [70, 3], [109, 2], [260, 1]] },
      { name: "Lanche da tarde", time: "15:30", items: [[52, 1], [469, 2], [222, 1]] },
      { name: "Jantar", time: "19:00", items: [[301, 1], [91, 3], [112, 3], [260, 1.5]] },
      { name: "Ceia", time: "21:30", items: [[449, 1], [7, 2]] },
    ],
  },
  {
    key: "pessoa-idosa",
    name: "Pessoa idosa, mais proteína 1.700 kcal",
    description: "Proteína nas refeições principais e preparos macios. Avalie a função renal e a dificuldade para engolir.",
    kcal: 1700,
    generalNotes: "Prefira preparos macios e úmidos. Beba água ao longo do dia, mesmo sem sede. Avise se tiver dificuldade para mastigar ou engolir.",
    meals: [
      { name: "Café da manhã", time: "07:30", items: [[459, 3], [7, 3], [182, 1], [488, 2]] },
      { name: "Lanche da manhã", time: "10:00", items: [[226, 1]] },
      { name: "Almoço", time: "12:30", items: [[408, 1], [3, 4], [561, 1], [64, 2], [116, 2], [260, 1], [214, 1]] },
      { name: "Lanche da tarde", time: "15:30", items: [[448, 1], [7, 1], [239, 5]] },
      { name: "Jantar", time: "19:00", items: [[326, 4], [91, 3], [109, 2], [260, 1]] },
      { name: "Ceia", time: "21:00", items: [[459, 2]] },
    ],
  },
  {
    key: "sem-gluten-sem-lactose",
    name: "Sem glúten e sem lactose 1.800 kcal",
    description: "Sem trigo, aveia nem laticínios. Na doença celíaca, confira também os rótulos e o contato com glúten no preparo.",
    kcal: 1800,
    generalNotes: `${WATER} Leia os rótulos, inclusive do cuscuz e das castanhas: eles informam se contém glúten e lactose. Se você tem doença celíaca, use utensílios separados no preparo.`,
    meals: [
      { name: "Café da manhã", time: "07:00", items: [[533, 1.5], [488, 2], [226, 1]] },
      { name: "Lanche da manhã", time: "10:00", items: [[182, 1], [589, 3]] },
      { name: "Almoço", time: "12:30", items: [[3, 5], [561, 1], [377, 1], [78, 1], [157, 0.5], [260, 1], [214, 1]] },
      { name: "Lanche da tarde", time: "16:00", items: [[163, 3], [222, 1]] },
      { name: "Jantar", time: "19:30", items: [[129, 3], [318, 2], [116, 3], [109, 2], [260, 1]] },
      { name: "Ceia", time: "21:30", items: [[207, 1]] },
    ],
  },
  {
    key: "vegano",
    name: "Vegano 1.800 kcal",
    description: "Sem alimentos de origem animal. Não fornece vitamina B12: avalie a suplementação. Rico em fibra.",
    kcal: 1800,
    generalNotes: `${WATER} Confira no rótulo se o pão não leva leite, ovo ou manteiga. Prefira bebida de soja enriquecida com cálcio. Siga a orientação que receber sobre a vitamina B12.`,
    meals: [
      { name: "Café da manhã", time: "07:00", items: [[53, 1], [584, 3], [260, 0.5], [226, 1]] },
      { name: "Lanche da manhã", time: "10:00", items: [[582, 1], [182, 1], [7, 3], [594, 1]] },
      { name: "Almoço", time: "12:30", items: [[1, 6], [567, 1.5], [584, 2], [116, 3], [157, 0.5], [593, 1], [214, 1]] },
      { name: "Lanche da tarde", time: "16:00", items: [[222, 1], [588, 6]] },
      { name: "Jantar", time: "19:30", items: [[577, 2], [88, 3], [100, 5], [260, 1]] },
      { name: "Ceia", time: "21:30", items: [[582, 1]] },
    ],
  },
];

export const DEFAULT_TEMPLATE_TACO_CODES = [
  ...new Set(DEFAULT_TEMPLATES.flatMap((t) => t.meals).flatMap((m) => m.items.map(([code]) => code))),
];

/** Id fixo do modelo pronto (uuid derivado da chave). */
export function defaultTemplateId(key: string): string {
  const h = createHash("sha256").update(`nutrindo:default-template:${key}`).digest("hex");
  const variant = ((parseInt(h.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Documento do modelo, com os ids dos alimentos deste banco. */
export function defaultTemplateContent(template: DefaultTemplate, foodIdByCode: Map<number, string>): DraftContent {
  return templateContentSchema.parse({
    meals: template.meals.map((meal, m) => ({
      id: `ml-${m + 1}`,
      name: meal.name,
      time: meal.time,
      items: meal.items.map(([code, quantity, measure = 0], i) => {
        const foodId = foodIdByCode.get(code);
        const reference = REFERENCE_FOODS[code]?.measures[measure];
        if (!foodId || !reference) throw new Error(`${template.key}: alimento ${code} sem cadastro ou sem medida ${measure}.`);
        return {
          id: `it-${m + 1}-${i + 1}`,
          foodId,
          quantity,
          measureId: referenceMeasureId(code, measure),
          grams: quantity * reference[2],
          substitutions: [],
        };
      }),
      notes: "",
      options: [],
    })),
    generalNotes: template.generalNotes,
  });
}

/** Grava os modelos prontos. Exige a TACO e as medidas de referência (pnpm db:seed). */
export async function seedDefaultTemplates(db: Database): Promise<{ saved: number; removed: number }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: foods.id, tacoCode: foods.tacoCode })
      .from(foods)
      .where(inArray(foods.tacoCode, DEFAULT_TEMPLATE_TACO_CODES.map(String)));
    const foodIdByCode = new Map(rows.map((r) => [Number(r.tacoCode), r.id]));
    const contents = DEFAULT_TEMPLATES.map((t) => defaultTemplateContent(t, foodIdByCode));

    const measureIds = [...new Set(contents.flatMap((c) => c.meals).flatMap((m) => m.items.map((i) => i.measureId!)))];
    const measures = await tx
      .select({ id: householdMeasures.id })
      .from(householdMeasures)
      .where(and(inArray(householdMeasures.id, measureIds), isNull(householdMeasures.ownerId)));
    if (measures.length !== measureIds.length) throw new Error("Faltam medidas de referência: rode antes pnpm db:seed.");

    for (const [i, template] of DEFAULT_TEMPLATES.entries()) {
      const values = { name: template.name, description: template.description, content: contents[i]! };
      await tx
        .insert(templates)
        .values({ id: defaultTemplateId(template.key), nutritionistId: null, kind: "plan", ...values })
        .onConflictDoUpdate({ target: templates.id, set: { ...values, updatedAt: new Date() }, setWhere: isNull(templates.nutritionistId) });
    }
    const removed = await tx
      .delete(templates)
      .where(and(isNull(templates.nutritionistId), eq(templates.kind, "plan"), notInArray(templates.id, DEFAULT_TEMPLATES.map((t) => defaultTemplateId(t.key)))))
      .returning({ id: templates.id });
    return { saved: DEFAULT_TEMPLATES.length, removed: removed.length };
  });
}
