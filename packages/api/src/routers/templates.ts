import { TRPCError } from "@trpc/server";
import { cloneMeals, contentOf, templateContentSchema } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { toDomainTemplate } from "../mappers/template";
import { assertOwnPlan, assertOwnTemplate, assertVisibleTemplate } from "../ownership";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

// Modelos de plano inteiro e de refeição. Sem dados de paciente: só o documento, nome e descrição.
// Os prontos do Nutrindo (sem dono) entram na lista e podem ser usados; só os próprios mudam.

const { templates } = schema;

const KIND = { plano: "plan", refeicao: "meal" } as const;

const name = z.string().trim().min(1, "Informe o nome do modelo").max(80);
const description = z.string().trim().max(140);

const saveOptions = {
  planId: z.uuid(),
  name,
  description: description.optional(),
  /** Leva as orientações das refeições (e as gerais, no modelo de plano). */
  includeGuidance: z.boolean(),
};

export const templatesRouter = createTRPCRouter({
  /** Modelos do nutricionista (de um tipo ou todos), mais recentes primeiro, e depois os prontos do Nutrindo, por nome. */
  list: nutritionistProcedure.input(z.object({ kind: z.enum(["plano", "refeicao"]).optional() })).query(async ({ ctx, input }) => {
    const rows = await ctx.db
      .select()
      .from(templates)
      .where(
        and(
          or(eq(templates.nutritionistId, ctx.nutritionistId), isNull(templates.nutritionistId)),
          input.kind ? eq(templates.kind, KIND[input.kind]) : undefined,
        ),
      )
      .orderBy(
        sql`${templates.nutritionistId} is null`,
        desc(sql`case when ${templates.nutritionistId} is not null then ${templates.createdAt} end`),
        asc(templates.name),
      );
    return rows.map(toDomainTemplate);
  }),

  get: nutritionistProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) =>
    toDomainTemplate(await assertVisibleTemplate(ctx.db, ctx.nutritionistId, input.id)),
  ),

  /** Modelo de plano a partir do rascunho ou de uma versão (sem os valores congelados). */
  saveFromPlan: nutritionistProcedure.input(z.object(saveOptions)).mutation(async ({ ctx, input }) => {
    const plan = await assertOwnPlan(ctx.db, ctx.nutritionistId, input.planId);
    // A suplementação é do paciente: não vai para o modelo.
    const { supplements: _s, ...document } = contentOf(plan.content);
    void _s;
    const content = templateContentSchema.parse({
      ...document,
      meals: cloneMeals(plan.content.meals, input.includeGuidance),
      generalNotes: input.includeGuidance ? plan.content.generalNotes : "",
    });
    const [row] = await ctx.db
      .insert(templates)
      .values({ nutritionistId: ctx.nutritionistId, kind: "plan", name: input.name, description: input.description ?? "", content })
      .returning({ id: templates.id });
    return { id: row!.id };
  }),

  /** Modelo de refeição a partir de uma refeição do plano. */
  saveFromMeal: nutritionistProcedure.input(z.object({ ...saveOptions, mealId: z.string().min(1).max(64) })).mutation(async ({ ctx, input }) => {
    const plan = await assertOwnPlan(ctx.db, ctx.nutritionistId, input.planId);
    const meal = plan.content.meals.find((m) => m.id === input.mealId);
    if (!meal) throw new TRPCError({ code: "NOT_FOUND", message: "Refeição não encontrada." });
    // Modelo de refeição não guarda a dieta de onde ela veio.
    const { dayId: _dayId, ...source } = meal;
    void _dayId;
    const content = templateContentSchema.parse({ meals: cloneMeals([source], input.includeGuidance), generalNotes: "" });
    const [row] = await ctx.db
      .insert(templates)
      .values({ nutritionistId: ctx.nutritionistId, kind: "meal", name: input.name, description: input.description ?? "", content })
      .returning({ id: templates.id });
    return { id: row!.id };
  }),

  rename: nutritionistProcedure.input(z.object({ id: z.uuid(), name })).mutation(async ({ ctx, input }) => {
    await assertOwnTemplate(ctx.db, ctx.nutritionistId, input.id);
    await ctx.db.update(templates).set({ name: input.name }).where(eq(templates.id, input.id));
    return { id: input.id };
  }),

  updateDescription: nutritionistProcedure.input(z.object({ id: z.uuid(), description })).mutation(async ({ ctx, input }) => {
    await assertOwnTemplate(ctx.db, ctx.nutritionistId, input.id);
    await ctx.db.update(templates).set({ description: input.description }).where(eq(templates.id, input.id));
    return { id: input.id };
  }),

  /** Planos criados a partir do modelo não mudam (são cópias). */
  delete: nutritionistProcedure.input(z.object({ id: z.uuid() })).mutation(async ({ ctx, input }) => {
    await assertOwnTemplate(ctx.db, ctx.nutritionistId, input.id);
    await ctx.db.delete(templates).where(eq(templates.id, input.id));
    return { id: input.id };
  }),
});
