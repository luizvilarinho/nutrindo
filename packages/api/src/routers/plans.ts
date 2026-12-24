import { TRPCError } from "@trpc/server";
import {
  APP_TIME_ZONE,
  cloneMeals,
  contentOf,
  draftContentSchema,
  freezeMeals,
  goalValuesSchema,
  insertMeals,
  isValidPlanEnd,
  kcalRange,
  PLAN_LIMITS,
  planContentSchema,
  planGoalStatus,
  planSummary,
  publishChecks,
  planDays,
  resolveDays,
  todayIn,
  validateForPublish,
  type DraftListItem,
  type Food,
  type PatientGoal,
  type Plan,
  type PlanGoal,
  type PlanListItem,
} from "@nutrindo/core";
import { schema, type PlanRow } from "@nutrindo/db";
import { and, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { audit } from "../audit";
import { lockNutritionist } from "../billing/subscriptions";
import { emitConversion, nutritionistOrigin } from "../conversion";
import type { DbExecutor } from "../db";
import { contentFoodIds, foodsMap } from "../food-data";
import { toDomainGoal } from "../mappers/goal";
import { toDomainPlan, toSharedPlan } from "../mappers/plan";
import { assertOwnPatient, assertOwnPlan, assertOwnTemplate } from "../ownership";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

// Planos: rascunho editado pelo construtor (autosave com revisão), publicação imutável e histórico.

const { foods, householdMeasures, nutritionists, patientGoals, patients, planReads, plans } = schema;

const CONFLICT_MESSAGE = "Este rascunho foi alterado em outra aba.";
const ONLY_DRAFTS = "Só rascunhos podem ser editados.";
const PUBLISHED_CONFLICT = "Este plano foi alterado em outra aba.";

const planSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("zero") }),
  z.object({ kind: z.literal("modelo"), templateId: z.uuid() }),
  z.object({ kind: z.literal("plano"), planId: z.uuid() }),
]);

const revisionInput = { id: z.uuid(), revision: z.number().int().min(0) };

function badRequest(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}

async function currentGoalOf(db: DbExecutor, patientId: string): Promise<PatientGoal | null> {
  const [row] = await db.select().from(patientGoals).where(eq(patientGoals.patientId, patientId)).orderBy(desc(patientGoals.createdAt)).limit(1);
  return row ? toDomainGoal(row) : null;
}

/** Cópia da meta atual do paciente para um plano (nula se ele não tem meta). */
async function goalCopy(db: DbExecutor, patientId: string): Promise<PlanGoal | null> {
  const goal = await currentGoalOf(db, patientId);
  if (!goal) return null;
  const { id, patientId: _p, createdAt: _c, ...values } = goal;
  void _p;
  void _c;
  return { ...values, createdAt: new Date().toISOString(), inheritedFromGoalId: id, editedInPlan: false };
}

async function firstOpenedAt(db: DbExecutor, plan: Pick<PlanRow, "id" | "patientId">): Promise<Date | null> {
  const [row] = await db
    .select({ at: planReads.firstOpenedAt })
    .from(planReads)
    .where(and(eq(planReads.planId, plan.id), eq(planReads.patientId, plan.patientId)))
    .limit(1);
  return row?.at ?? null;
}

/** Origem para a nutricionista: cópia do plano de outro paciente leva o nome dele (montado aqui, nunca gravado). */
async function originLabel(db: DbExecutor, nutritionistId: string, row: PlanRow): Promise<Plan["basedOn"]> {
  const origin = row.basedOn;
  if (!origin) return null;
  if (origin.kind !== "plano" || !origin.planId) return { kind: origin.kind, name: origin.name };
  const [src] = await db
    .select({ patientId: plans.patientId, patientName: patients.name })
    .from(plans)
    .innerJoin(patients, eq(patients.id, plans.patientId))
    .where(and(eq(plans.id, origin.planId), eq(plans.nutritionistId, nutritionistId)))
    .limit(1);
  return { kind: "plano", name: src && src.patientId !== row.patientId ? `${origin.name} (${src.patientName})` : origin.name };
}

/** Rascunho do nutricionista na revisão informada (senão CONFLICT). */
async function assertDraft(db: DbExecutor, nutritionistId: string, id: string, revision: number): Promise<PlanRow> {
  const plan = await assertOwnPlan(db, nutritionistId, id);
  if (plan.status !== "draft") badRequest(ONLY_DRAFTS);
  if (plan.revision !== revision) throw new TRPCError({ code: "CONFLICT", message: CONFLICT_MESSAGE });
  return plan;
}

/** Grava no rascunho só se a revisão ainda é a mesma; devolve a nova. */
async function writeDraft(
  db: DbExecutor,
  plan: Pick<PlanRow, "id" | "revision">,
  values: Partial<Pick<PlanRow, "title" | "content" | "goal">>,
): Promise<{ revision: number; updatedAt: Date }> {
  const [row] = await db
    .update(plans)
    .set({ ...values, revision: sql`${plans.revision} + 1` })
    .where(and(eq(plans.id, plan.id), eq(plans.revision, plan.revision), eq(plans.status, "draft")))
    .returning({ revision: plans.revision, updatedAt: plans.updatedAt });
  if (!row) throw new TRPCError({ code: "CONFLICT", message: CONFLICT_MESSAGE });
  return row;
}

/** Fim do plano: de hoje (em São Paulo) até um ano. */
function assertEndDate(endsOn: string | null): void {
  if (endsOn && !isValidPlanEnd(endsOn, todayIn(APP_TIME_ZONE, new Date()))) badRequest("Escolha uma data de hoje em diante, em até 1 ano.");
}

/**
 * Muda o que o plano publicado aceita (orientações e fim), sem nova versão: só se a revisão ainda é a mesma.
 * Refeições, dietas e meta seguem travadas pela trigger.
 */
async function writePublished(
  db: DbExecutor,
  nutritionistId: string,
  input: { id: string; revision: number },
  values: { content: SQL } | { endsOn: string | null },
): Promise<{ plan: PlanRow; revision: number }> {
  const plan = await assertOwnPlan(db, nutritionistId, input.id);
  if (plan.status !== "published") badRequest("Só o plano publicado pode ser alterado aqui.");
  const [row] = await db
    .update(plans)
    .set({ ...values, revision: sql`${plans.revision} + 1` })
    .where(and(eq(plans.id, plan.id), eq(plans.nutritionistId, nutritionistId), eq(plans.revision, input.revision), eq(plans.status, "published")))
    .returning({ revision: plans.revision });
  if (!row) throw new TRPCError({ code: "CONFLICT", message: PUBLISHED_CONFLICT });
  return { plan, revision: row.revision };
}

/** Documento de rascunho validado; acima dos limites responde BAD_REQUEST. */
function draftContent(content: unknown) {
  const parsed = draftContentSchema.safeParse(content);
  if (!parsed.success) badRequest("O plano passou do limite de refeições, alimentos ou texto.");
  return parsed.data;
}

/**
 * Novo rascunho (mesma semântica do mock): em branco ("Novo plano"), de modelo (título do modelo)
 * ou cópia de outro plano da mesma nutricionista, sem os valores congelados. A meta é a cópia
 * da meta atual do paciente de destino.
 */
async function createDraft(
  db: DbExecutor,
  nutritionistId: string,
  input: { patientId: string; source: z.infer<typeof planSourceSchema>; title?: string },
): Promise<string> {
  await assertOwnPatient(db, nutritionistId, input.patientId);
  let content: ReturnType<typeof contentOf> = { meals: [], generalNotes: "" };
  let title = "Novo plano";
  let basedOn: PlanRow["basedOn"] = null;
  if (input.source.kind === "modelo") {
    const tpl = await assertOwnTemplate(db, nutritionistId, input.source.templateId);
    content = contentOf(tpl.content);
    title = tpl.name;
    basedOn = { kind: "modelo", name: tpl.name };
  } else if (input.source.kind === "plano") {
    const src = await assertOwnPlan(db, nutritionistId, input.source.planId);
    content = contentOf(src.content);
    title = src.title;
    // Sem o nome do paciente de origem: ele é montado só para a nutricionista (`originLabel`).
    basedOn = { kind: "plano", name: src.title, planId: src.id };
  }
  const [row] = await db
    .insert(plans)
    .values({
      patientId: input.patientId,
      nutritionistId,
      title: input.title?.trim() || title,
      status: "draft",
      goal: await goalCopy(db, input.patientId),
      content: draftContent({ ...content, meals: cloneMeals(content.meals) }),
      basedOn,
    })
    .returning({ id: plans.id });
  return row!.id;
}

/**
 * Confere que cada alimento do documento é visível (TACO aprovado ou próprio, inclusive excluído)
 * e cada medida é do alimento e de referência ou do nutricionista.
 */
async function assertDocumentFoods(db: DbExecutor, nutritionistId: string, content: Pick<Plan, "meals">): Promise<void> {
  const ids = contentFoodIds(content);
  const invalid = () => badRequest("O plano tem um alimento ou medida que não está no seu catálogo.");
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (ids.some((id) => !uuid.test(id))) invalid();
  if (ids.length) {
    const rows = await db
      .select({ id: foods.id })
      .from(foods)
      .where(
        and(
          inArray(foods.id, ids),
          or(and(isNull(foods.ownerId), eq(foods.status, "approved")), eq(foods.ownerId, nutritionistId)),
        ),
      );
    if (rows.length !== ids.length) invalid();
  }
  const used = new Map<string, string>();
  const collect = (r: { foodId: string; measureId: string | null }) => {
    if (r.measureId) used.set(r.measureId, r.foodId);
  };
  for (const m of content.meals) {
    for (const i of [...m.items, ...m.options.flatMap((o) => o.items)]) {
      collect(i);
      i.substitutions.forEach(collect);
    }
  }
  if (used.size === 0) return;
  const measureIds = Array.from(used.keys());
  if (measureIds.some((id) => !uuid.test(id))) invalid();
  const rows = await db
    .select({ id: householdMeasures.id, foodId: householdMeasures.foodId })
    .from(householdMeasures)
    .where(
      and(
        inArray(householdMeasures.id, measureIds),
        or(isNull(householdMeasures.ownerId), eq(householdMeasures.ownerId, nutritionistId)),
      ),
    );
  if (rows.length !== measureIds.length || rows.some((r) => used.get(r.id) !== r.foodId)) invalid();
}

/** Energia por dieta: a menor e a maior (com os alimentos atuais nos rascunhos; versões publicadas usam o congelado). */
function kcalOf(foodMap: Map<string, Food>, content: Pick<Plan, "meals" | "days">) {
  const days = resolveDays(foodMap, content);
  return { dayCount: days.length, ...kcalRange(days) };
}

export const plansRouter = createTRPCRouter({
  /** Vigente, rascunhos e histórico do paciente, sem o documento, com energia e situação da meta. */
  listByPatient: nutritionistProcedure.input(z.object({ patientId: z.uuid() })).query(async ({ ctx, input }) => {
    await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
    const [rows, goal] = await Promise.all([
      ctx.db
        .select({ plan: plans, firstOpenedAt: planReads.firstOpenedAt })
        .from(plans)
        .leftJoin(planReads, and(eq(planReads.planId, plans.id), eq(planReads.patientId, plans.patientId)))
        .where(eq(plans.patientId, input.patientId)),
      currentGoalOf(ctx.db, input.patientId),
    ]);
    const draftFoodIds = rows.filter((r) => r.plan.status === "draft").flatMap((r) => contentFoodIds(r.plan.content));
    const foodMap = await foodsMap(ctx.db, ctx.nutritionistId, Array.from(new Set(draftFoodIds)).slice(0, 300));
    const items: PlanListItem[] = rows.map(({ plan, firstOpenedAt }) => {
      const domain = toDomainPlan(plan, firstOpenedAt);
      const { meals: _m, generalNotes: _g, days: _d, ...header } = domain;
      void _m;
      void _d;
      void _g;
      return {
        ...header,
        revision: plan.revision,
        mealCount: plan.content.meals.length,
        ...kcalOf(foodMap, plan.content),
        goalStatus: planGoalStatus(domain, goal),
      };
    });
    return planSummary(items);
  }),

  /** Rascunho, vigente ou versão arquivada, com a revisão (trava do autosave). */
  get: nutritionistProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const row = await assertOwnPlan(ctx.db, ctx.nutritionistId, input.id);
    const [opened, basedOn] = await Promise.all([firstOpenedAt(ctx.db, row), originLabel(ctx.db, ctx.nutritionistId, row)]);
    return { plan: { ...toDomainPlan(row, opened), basedOn }, revision: row.revision };
  }),

  /** Rascunhos do nutricionista (todos os pacientes), editados por último primeiro. */
  drafts: nutritionistProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: plans.id,
        title: plans.title,
        updatedAt: plans.updatedAt,
        revision: plans.revision,
        mealCount: sql<number>`jsonb_array_length(${plans.content}->'meals')`.mapWith(Number),
        days: sql<Plan["days"] | null>`${plans.content}->'days'`,
        patient: { id: patients.id, name: patients.name, active: patients.active },
      })
      .from(plans)
      .innerJoin(patients, eq(patients.id, plans.patientId))
      .where(and(eq(plans.nutritionistId, ctx.nutritionistId), eq(plans.status, "draft")))
      .orderBy(desc(plans.updatedAt));
    return rows.map((r): DraftListItem => ({ ...r, days: r.days ? planDays({ days: r.days }).map(({ id, name }) => ({ id: id!, name })) : undefined, updatedAt: r.updatedAt.toISOString() }));
  }),

  create: nutritionistProcedure
    .input(z.object({ patientId: z.uuid(), source: planSourceSchema, title: z.string().max(80).optional() }))
    .mutation(async ({ ctx, input }) => ({ id: await createDraft(ctx.db, ctx.nutritionistId, input) })),

  /** Novo rascunho a partir de um plano do mesmo paciente. `goal: "plano"` mantém a meta do plano de origem. */
  createDraftFrom: nutritionistProcedure
    .input(z.object({ planId: z.uuid(), goal: z.enum(["paciente", "plano"]).optional() }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const src = await assertOwnPlan(tx, ctx.nutritionistId, input.planId);
        const id = await createDraft(tx, ctx.nutritionistId, { patientId: src.patientId, source: { kind: "plano", planId: src.id } });
        if (input.goal === "plano") await tx.update(plans).set({ goal: src.goal }).where(eq(plans.id, id));
        return { id };
      }),
    ),

  /** Cópia do plano como rascunho de outro paciente da mesma nutricionista, com a meta dele. */
  duplicateToPatient: nutritionistProcedure.input(z.object({ planId: z.uuid(), patientId: z.uuid() })).mutation(async ({ ctx, input }) => ({
    id: await createDraft(ctx.db, ctx.nutritionistId, { patientId: input.patientId, source: { kind: "plano", planId: input.planId } }),
  })),

  /** Autosave do construtor. Revisão diferente da enviada responde CONFLICT. */
  saveDraft: nutritionistProcedure
    .input(z.object({ ...revisionInput, title: z.string().max(80), content: draftContentSchema }))
    .mutation(async ({ ctx, input }) => {
      const plan = await assertDraft(ctx.db, ctx.nutritionistId, input.id, input.revision);
      await assertDocumentFoods(ctx.db, ctx.nutritionistId, input.content);
      return writeDraft(ctx.db, plan, { title: input.title.trim() || "Novo plano", content: input.content });
    }),

  deleteDraft: nutritionistProcedure.input(z.object({ id: z.uuid() })).mutation(async ({ ctx, input }) => {
    const plan = await assertOwnPlan(ctx.db, ctx.nutritionistId, input.id);
    if (plan.status !== "draft") badRequest("Só rascunhos podem ser excluídos.");
    await ctx.db.delete(plans).where(eq(plans.id, plan.id));
    return { ok: true as const };
  }),

  /** Meta própria do plano (não altera a meta do paciente). `null` remove a meta. */
  setGoal: nutritionistProcedure
    .input(z.object({ ...revisionInput, values: goalValuesSchema.nullable() }))
    .mutation(async ({ ctx, input }) => {
      const plan = await assertDraft(ctx.db, ctx.nutritionistId, input.id, input.revision);
      const goal: PlanGoal | null = input.values
        ? { ...input.values, createdAt: new Date().toISOString(), inheritedFromGoalId: plan.goal?.inheritedFromGoalId ?? null, editedInPlan: true }
        : null;
      const { revision } = await writeDraft(ctx.db, plan, { goal });
      return { revision };
    }),

  /** "Atualizar para a meta atual": copia a meta atual do paciente para o rascunho. */
  syncGoal: nutritionistProcedure.input(z.object(revisionInput)).mutation(async ({ ctx, input }) => {
    const plan = await assertDraft(ctx.db, ctx.nutritionistId, input.id, input.revision);
    const { revision } = await writeDraft(ctx.db, plan, { goal: await goalCopy(ctx.db, plan.patientId) });
    return { revision };
  }),

  /** Soma as refeições do modelo ao fim do rascunho, na dieta escolhida (não substitui as existentes). */
  applyMealTemplate: nutritionistProcedure.input(z.object({ ...revisionInput, templateId: z.uuid(), dayId: z.string().max(64).optional() })).mutation(async ({ ctx, input }) => {
    const plan = await assertDraft(ctx.db, ctx.nutritionistId, input.id, input.revision);
    const tpl = await assertOwnTemplate(ctx.db, ctx.nutritionistId, input.templateId);
    const day = plan.content.days?.find((d) => d.id === input.dayId);
    if (plan.content.days && !day) badRequest("Escolha em qual dieta a refeição entra.");
    const content = draftContent(contentOf(insertMeals(toDomainPlan(plan, null), tpl.content.meals, day?.id ?? null).plan));
    const { revision } = await writeDraft(ctx.db, plan, { content });
    return { revision };
  }),

  /** Bloqueios e avisos antes de publicar, com os alimentos do banco. */
  publishChecks: nutritionistProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const plan = await assertOwnPlan(ctx.db, ctx.nutritionistId, input.id);
    if (plan.status !== "draft") return { errors: ["Só rascunhos podem ser publicados."], warnings: [], targets: {} };
    const foodMap = await foodsMap(ctx.db, ctx.nutritionistId, contentFoodIds(plan.content));
    return publishChecks(foodMap, { ...plan.content, goal: plan.goal });
  }),

  /**
   * Publica numa transação: trava o rascunho, confere a revisão, valida, congela os alimentos
   * (valores do banco), arquiva o vigente e audita. A versão publicada não muda mais (trigger).
   * O 1º plano publicado da nutricionista dispara o evento `ativacao`, depois do commit.
   */
  publish: nutritionistProcedure.input(z.object({ ...revisionInput, endsOn: z.iso.date().nullish() })).mutation(async ({ ctx, input }) => {
    const endsOn = input.endsOn ?? null;
    assertEndDate(endsOn);
    const result = await ctx.db.transaction(async (tx) => {
      // Trava a nutricionista (primeiro, na mesma ordem das outras travas): duas publicações ao mesmo tempo
      // não contam as duas como a 1ª.
      await lockNutritionist(tx, ctx.nutritionistId);
      const [plan] = await tx
        .select()
        .from(plans)
        .where(and(eq(plans.id, input.id), eq(plans.nutritionistId, ctx.nutritionistId)))
        .for("update")
        .limit(1);
      if (!plan) throw new TRPCError({ code: "NOT_FOUND", message: "Plano não encontrado." });
      // Trava o paciente: dois rascunhos dele publicados ao mesmo tempo entram um depois do outro.
      await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, plan.patientId)).for("update");
      if (plan.status !== "draft") return { ok: false as const, errors: ["Só rascunhos podem ser publicados."] };
      if (plan.revision !== input.revision) throw new TRPCError({ code: "CONFLICT", message: CONFLICT_MESSAGE });

      const foodMap = await foodsMap(tx, ctx.nutritionistId, contentFoodIds(plan.content));
      const { errors } = validateForPublish(foodMap, plan.content);
      if (errors.length) return { ok: false as const, errors };
      const frozen = planContentSchema.safeParse({ ...plan.content, meals: freezeMeals(foodMap, plan.content.meals) });
      if (!frozen.success) return { ok: false as const, errors: ["Confira as quantidades do plano antes de publicar."] };

      const [published] = await tx
        .select({ id: plans.id })
        .from(plans)
        .where(and(eq(plans.nutritionistId, ctx.nutritionistId), isNotNull(plans.publishedAt)))
        .limit(1);
      const now = new Date();
      await tx
        .update(plans)
        // A revisão sobe para a tela aberta no plano antigo perceber que ele foi arquivado.
        .set({ status: "archived", archivedAt: now, revision: sql`${plans.revision} + 1` })
        .where(and(eq(plans.patientId, plan.patientId), eq(plans.status, "published")));
      await tx
        .update(plans)
        .set({ status: "published", content: frozen.data, publishedAt: now, endsOn, revision: sql`${plans.revision} + 1` })
        .where(eq(plans.id, plan.id));
      await audit(tx, {
        actor: { userId: ctx.user.id, area: "nutritionist" },
        action: "plan.published",
        resourceType: "plan",
        resourceId: plan.id,
        patientId: plan.patientId,
        metadata: { planId: plan.id, revision: plan.revision, hasEnd: endsOn !== null },
      });
      return { ok: true as const, id: plan.id, first: !published };
    });
    if (!result.ok) return result;
    if (result.first) {
      await emitConversion(ctx.conversions, async () => ({
        name: "ativacao",
        props: { tipo: "plano", origem: await nutritionistOrigin(ctx.db, ctx.nutritionistId) },
      }));
    }
    return { ok: true as const, id: result.id };
  }),

  /**
   * Orientações gerais do plano publicado, sem nova versão: o paciente vê na hora. A auditoria registra
   * que mudou, nunca o texto.
   */
  updateNotes: nutritionistProcedure
    .input(z.object({ ...revisionInput, generalNotes: z.string().max(PLAN_LIMITS.generalNotes) }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const { plan, revision } = await writePublished(tx, ctx.nutritionistId, input, {
          content: sql`jsonb_set(${plans.content}, '{generalNotes}', to_jsonb(${input.generalNotes}::text))`,
        });
        await audit(tx, {
          actor: { userId: ctx.user.id, area: "nutritionist" },
          action: "plan.notes_updated",
          resourceType: "plan",
          resourceId: plan.id,
          patientId: plan.patientId,
          metadata: { planId: plan.id, revision },
        });
        return { revision };
      }),
    ),

  /** Fim previsto do plano publicado, sem nova versão. `null` tira a data. */
  setEndDate: nutritionistProcedure.input(z.object({ ...revisionInput, endsOn: z.iso.date().nullable() })).mutation(({ ctx, input }) => {
    assertEndDate(input.endsOn);
    return ctx.db.transaction(async (tx) => {
      const { plan, revision } = await writePublished(tx, ctx.nutritionistId, input, { endsOn: input.endsOn });
      await audit(tx, {
        actor: { userId: ctx.user.id, area: "nutritionist" },
        action: "plan.end_changed",
        resourceType: "plan",
        resourceId: plan.id,
        patientId: plan.patientId,
        metadata: { planId: plan.id, revision, hasEnd: input.endsOn !== null },
      });
      return { revision };
    });
  }),

  /** Dados do PDF: qualquer versão, com o nome do paciente e o contato profissional. */
  pdfData: nutritionistProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const row = await assertOwnPlan(ctx.db, ctx.nutritionistId, input.id);
    const [[patient], [settings]] = await Promise.all([
      ctx.db.select({ name: patients.name, hideNumbers: patients.hideNumbers }).from(patients).where(eq(patients.id, row.patientId)).limit(1),
      ctx.db
        .select({ showNumbersByDefault: nutritionists.showNumbersByDefault })
        .from(nutritionists)
        .where(eq(nutritionists.userId, ctx.nutritionistId))
        .limit(1),
    ]);
    return {
      // O PDF vai para o paciente: sem a origem do plano.
      plan: toSharedPlan(row, await firstOpenedAt(ctx.db, row)),
      // `hideNumbers` nulo segue a configuração do nutricionista (como em `patients.get`).
      patient: { name: patient?.name ?? "", hideNumbers: patient?.hideNumbers ?? !(settings?.showNumbersByDefault ?? true) },
      nutritionist: ctx.viewer.nutritionist!,
    };
  }),
});
