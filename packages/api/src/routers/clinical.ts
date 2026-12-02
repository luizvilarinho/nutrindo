import { assessmentSchema, goalValuesSchema } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { z } from "zod";
import { assertOwnPatient } from "../ownership";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

// Só gravações: a leitura vem em `patients.get`. Nada aqui vai para a auditoria (é conteúdo clínico).

const { anamneses, assessments, patientGoals } = schema;

const text = z.string().trim().max(5000, "Use até 5.000 caracteres");

const anamnesisSchema = z.object({
  objectives: text,
  routine: text,
  physicalActivity: text,
  preferences: text,
  aversions: text,
  restrictions: text,
  professionalNotes: text,
});

export const clinicalRouter = createTRPCRouter({
  saveAnamnesis: nutritionistProcedure.input(z.object({ patientId: z.uuid(), data: anamnesisSchema })).mutation(async ({ ctx, input }) => {
    await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
    const values = { ...input.data, updatedBy: ctx.nutritionistId, updatedAt: new Date() };
    const [row] = await ctx.db
      .insert(anamneses)
      .values({ patientId: input.patientId, ...values })
      .onConflictDoUpdate({ target: anamneses.patientId, set: values })
      .returning({ updatedAt: anamneses.updatedAt });
    return { updatedAt: row!.updatedAt };
  }),

  /** Avaliação com os valores do formulário (texto com vírgula, validados pelo `assessmentSchema`). */
  addAssessment: nutritionistProcedure.input(assessmentSchema.extend({ patientId: z.uuid() })).mutation(async ({ ctx, input }) => {
    await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
    const [row] = await ctx.db
      .insert(assessments)
      .values({ patientId: input.patientId, date: input.date, weightKg: input.weightKg, heightM: input.heightM })
      .returning({ id: assessments.id });
    return { id: row!.id };
  }),

  /** Nova versão da meta (a mais recente é a atual). */
  saveGoal: nutritionistProcedure.input(z.object({ patientId: z.uuid(), values: goalValuesSchema })).mutation(async ({ ctx, input }) => {
    await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
    const v = input.values;
    const [row] = await ctx.db
      .insert(patientGoals)
      .values({
        patientId: input.patientId,
        kcal: v.kcal,
        proteinG: v.proteinG,
        carbsG: v.carbsG,
        fatG: v.fatG,
        fiberG: v.fiberG,
        macroInputMode: v.macroInputMode,
        macroPct: v.macroPct ?? null,
        referenceWeightKg: v.referenceWeightKg,
        source: v.source,
        formula: v.formula ?? null,
      })
      .returning({ id: patientGoals.id });
    return { id: row!.id };
  }),
});
