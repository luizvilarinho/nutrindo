// Documento do plano e do modelo (coluna `content jsonb`): refeições, itens, opções e substituições.
// Validado em toda gravação. Os limites protegem o banco e o construtor de documentos gigantes.
import { z } from "zod";
import { KCAL_MAX, KCAL_MIN } from "./goals";
import { MAX_DAYS, hasCoherentDays, mealsOfDay, planDays } from "./plan-days";
import { MAX_EXTRA_OPTIONS } from "./plan-edit";

export const PLAN_LIMITS = {
  /** Refeições em cada dieta. */
  meals: 12,
  days: MAX_DAYS,
  dayName: 40,
  itemsPerOption: 40,
  substitutionsPerItem: 10,
  extraOptions: MAX_EXTRA_OPTIONS,
  name: 80,
  notes: 2000,
  generalNotes: 5000,
  supplements: 2000,
  grams: 5000,
  /** Teto do rascunho: só protege o banco (o construtor bloqueia a publicação acima de 5.000 g). */
  draftAmount: 1_000_000,
} as const;

const localId = z.string().min(1).max(64);
const nutrient = z.number().min(0).nullable();
const nutrientsSchema = z.object({ kcal: nutrient, proteinG: nutrient, carbsG: nutrient, fatG: nutrient, fiberG: nutrient });

const measureSchemaDoc = z.object({
  id: localId,
  label: z.string().max(PLAN_LIMITS.name),
  plural: z.string().max(PLAN_LIMITS.name),
  grams: z.number().positive().max(PLAN_LIMITS.grams),
  source: z.enum(["pof", "nutricionista"]),
  reviewed: z.boolean(),
});

const snapshotSchema = z.object({
  name: z.string().max(200),
  friendlyName: z.string().max(200).optional(),
  friendlyPlural: z.string().max(200).optional(),
  source: z.enum(["taco", "proprio"]),
  per100g: nutrientsSchema,
  measure: measureSchemaDoc.optional(),
});

/**
 * Monta o schema do documento. Publicado: quantidades e gramas > 0 e o snapshot de cada item.
 * Rascunho e modelo: sem snapshot (a chave é removida) e quantidade 0 aceita, porque o construtor
 * grava 0 quando o campo está vazio ou inválido (o item fica fora do total e a publicação bloqueia).
 * Acima de 5.000 g o rascunho também salva (o item fica fora do total e a publicação bloqueia).
 */
function contentSchema(kind: "published" | "draft") {
  const amount =
    kind === "published" ? z.number().positive().max(PLAN_LIMITS.grams) : z.number().min(0).max(PLAN_LIMITS.draftAmount);
  const rowShape = {
    id: localId,
    foodId: z.string().min(1).max(64),
    quantity: amount,
    measureId: localId.nullable(),
    grams: amount,
    gramsOverride: z.boolean().optional(),
  };
  const row = kind === "published" ? z.object({ ...rowShape, snapshot: snapshotSchema.optional() }) : z.object(rowShape);
  const item = row.extend({ substitutions: z.array(row).max(PLAN_LIMITS.substitutionsPerItem) });
  const items = z.array(item).max(PLAN_LIMITS.itemsPerOption);
  const notes = z.string().max(PLAN_LIMITS.notes);
  const meal = z.object({
    id: localId,
    dayId: localId.optional(),
    name: z.string().max(PLAN_LIMITS.name),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o horário no formato HH:MM"),
    items,
    notes,
    options: z.array(z.object({ id: localId, items, notes })).max(PLAN_LIMITS.extraOptions),
  });
  // Nome vazio passa no rascunho (salva durante a digitação); a publicação bloqueia.
  const day = z.object({
    id: localId,
    name: z.string().max(PLAN_LIMITS.dayName),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  });
  return z
    .object({
      days: z.array(day).min(2).max(PLAN_LIMITS.days).optional(),
      meals: z.array(meal).max(PLAN_LIMITS.meals * PLAN_LIMITS.days),
      generalNotes: z.string().max(PLAN_LIMITS.generalNotes),
      supplements: z.string().max(PLAN_LIMITS.supplements).optional(),
    })
    .superRefine((content, ctx) => {
      if (!hasCoherentDays(content)) {
        ctx.addIssue({ code: "custom", path: ["days"], message: "As dietas do plano estão inconsistentes." });
      } else if (planDays(content).some((d) => mealsOfDay(content, d.id).length > PLAN_LIMITS.meals)) {
        ctx.addIssue({ code: "custom", path: ["meals"], message: `Cada dieta aceita até ${PLAN_LIMITS.meals} refeições.` });
      }
    });
}

/** Versão publicada (congelada). */
export const planContentSchema = contentSchema("published");
/** Rascunho em edição. */
export const draftContentSchema = contentSchema("draft");
/** Modelo de plano ou de refeição: mesmo formato do rascunho. */
export const templateContentSchema = draftContentSchema;

export type PlanContent = z.infer<typeof planContentSchema>;
export type DraftContent = z.infer<typeof draftContentSchema>;

const grams = z.number().min(0).max(PLAN_LIMITS.grams).nullable();

export const goalValuesSchema = z.object({
  kcal: z.number().min(KCAL_MIN).max(KCAL_MAX),
  proteinG: grams,
  carbsG: grams,
  fatG: grams,
  fiberG: grams,
  macroInputMode: z.enum(["g", "gkg", "pct"]),
  macroPct: z.object({ proteinG: z.number().min(0).max(100), carbsG: z.number().min(0).max(100), fatG: z.number().min(0).max(100) }).optional(),
  referenceWeightKg: z.number().positive().max(400).nullable(),
  source: z.enum(["manual", "formula"]),
  formula: z
    .object({
      method: z.enum(["mifflin", "harris1984", "harris1919"]),
      assessmentId: z.string().min(1).max(64),
      assessmentDate: z.iso.date(),
      weightKg: z.number().positive(),
      heightM: z.number().positive(),
      ageYears: z.number().int().min(0),
      sex: z.enum(["F", "M"]),
      activityFactor: z.number().positive(),
      adjustmentKcal: z.number(),
      bmrKcal: z.number(),
      teeKcal: z.number(),
      suggestedKcal: z.number(),
    })
    .optional(),
});

/** Cópia da meta guardada no plano. */
export const planGoalSchema = goalValuesSchema.extend({
  createdAt: z.string(),
  inheritedFromGoalId: z.string().nullable(),
  editedInPlan: z.boolean(),
});
