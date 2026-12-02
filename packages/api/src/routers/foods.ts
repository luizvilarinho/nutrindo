import { TRPCError } from "@trpc/server";
import { type Food, foodSearchInputSchema, MEASURE_NAME_TAKEN, normalize, recentFoodIds, TACO_GROUPS, type Substitution } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { and, asc, count, desc, eq, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { DbExecutor } from "../db";
import { foodsByIds, rewriteDrafts, usesFood, visibleFood, withMeasures } from "../food-data";
import { toDomainPlanStatus } from "../mappers/plan";
import { assertOwnFood, assertOwnMeasure, assertVisibleFood } from "../ownership";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

const { foods, householdMeasures, patients, plans } = schema;

/** Escapa curingas do LIKE para a busca tratar o texto do usuário literalmente. */
function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Nome e nome amigável, em minúsculas e sem acento (mesma forma do `normalize` do core, com pontuação). */
const searchText = sql`app_private.f_unaccent(lower(${foods.name} || ' ' || coalesce(${foods.friendlyName}, '')))`;

function termsOf(query: string | undefined): string[] {
  return normalize(query ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 8);
}

/** Semelhança mínima de palavra para aceitar um erro de digitação (operador `<%` do pg_trgm). */
const WORD_SIMILARITY_THRESHOLD = "0.4";

/**
 * Todos os termos aparecem; a partir de 4 letras, aceita um erro de digitação ("frango grelado").
 * `like` e `<%` usam o índice trigram de `searchText` (0007); rode com `withWordSimilarity`.
 */
function matchTerms(terms: string[]): SQL | undefined {
  if (terms.length === 0) return undefined;
  return and(
    ...terms.map((t) => {
      const like = sql`${searchText} like ${`%${escapeLike(t)}%`}`;
      return t.length >= 4 ? or(like, sql`${t} operator(extensions.<%) ${searchText}`) : like;
    }),
  );
}

/** Roda a busca numa transação com o limite de semelhança do `<%` valendo só para ela. */
function withWordSimilarity<T>(db: Database, run: (tx: DbExecutor) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`);
    return run(tx);
  });
}

/** Nome que começa pelo primeiro termo, depois os mais parecidos e os nomes mais curtos. */
function byRelevance(terms: string[]): SQL[] {
  return [
    desc(sql`app_private.f_unaccent(lower(${foods.name})) like ${`${escapeLike(terms[0]!)}%`}`),
    desc(sql`extensions.word_similarity(${terms.join(" ")}, ${searchText})`),
    asc(sql`length(${foods.name})`),
    asc(foods.name),
    asc(foods.id),
  ];
}

/** Alimentos visíveis que batem com a busca, por relevância (a busca do construtor e a global). */
export async function searchFoodRows(db: Database, nutritionistId: string, query: string, limit: number) {
  const terms = termsOf(query);
  if (terms.length === 0) return [];
  return withWordSimilarity(db, (tx) =>
    tx
      .select()
      .from(foods)
      .where(and(visibleFood(nutritionistId), matchTerms(terms)))
      .orderBy(...byRelevance(terms))
      .limit(limit),
  );
}

const byName = [asc(sql`app_private.f_unaccent(lower(${foods.name}))`), asc(foods.id)];

const nutrientValue = z.number().min(0).max(100_000).nullable();
const label = z.string().trim().min(1, "Informe o nome da medida, como colher de sopa").max(80);
const plural = z.string().trim().max(80);
const measureGrams = z.number().min(0.1).max(5000);

/** Alimento próprio com os valores da quantidade de referência (convertidos para 100 g ao salvar). */
const ownFoodSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do alimento").max(120),
  group: z.string().trim().max(80).nullable(),
  referenceGrams: z.number().min(0.1).max(5000),
  kcal: nutrientValue,
  proteinG: nutrientValue,
  carbsG: nutrientValue,
  fatG: nutrientValue,
  fiberG: nutrientValue,
  /** `id` só nas medidas já salvas (edição): mantém a referência dos itens de rascunho. */
  measures: z.array(z.object({ id: z.uuid().optional(), label, plural, grams: measureGrams })).max(20),
});
type OwnFoodInput = z.infer<typeof ownFoodSchema>;

function foodValues(input: OwnFoodInput) {
  const f = 100 / input.referenceGrams;
  const s = (v: number | null) => (v == null ? null : Math.round(v * f * 100) / 100);
  return {
    name: input.name,
    category: input.group || null,
    referenceGrams: input.referenceGrams,
    energyKcal: s(input.kcal),
    proteinG: s(input.proteinG),
    carbsG: s(input.carbsG),
    fatG: s(input.fatG),
    fiberG: s(input.fiberG),
  };
}

function measureNameError(): never {
  throw new TRPCError({ code: "BAD_REQUEST", message: MEASURE_NAME_TAKEN });
}

/** Nomes repetidos (sem acento e sem caixa) numa lista de medidas. */
function hasDuplicateNames(labels: string[]): boolean {
  const names = labels.map(normalize);
  return new Set(names).size !== names.length;
}

/** Nome já usado por outra medida visível do alimento. */
async function measureNameTaken(db: DbExecutor, nutritionistId: string, foodId: string, name: string, exceptId?: string): Promise<boolean> {
  const rows = await db
    .select({ id: householdMeasures.id, label: householdMeasures.label })
    .from(householdMeasures)
    .where(
      and(
        eq(householdMeasures.foodId, foodId),
        or(isNull(householdMeasures.ownerId), eq(householdMeasures.ownerId, nutritionistId)),
        exceptId ? ne(householdMeasures.id, exceptId) : undefined,
      ),
    );
  return rows.some((r) => normalize(r.label) === normalize(name));
}

/** Gramas de um item em medida caseira: inteiro, ou 1 casa abaixo de 10 g (mantém a quantidade válida). */
function roundItemGrams(g: number): number {
  return g < 10 ? Math.round(g * 10) / 10 : Math.round(g);
}

/** Rascunhos com a medida: recalcula os gramas, exceto itens com gramas ajustados à mão. */
const recalcRow = (measureId: string, grams: number) => (r: Substitution) =>
  r.measureId === measureId && !r.gramsOverride ? { ...r, grams: roundItemGrams(r.quantity * grams) } : r;

/** Medida removida: o item passa para gramas, mantendo os gramas atuais. */
const toGramsRow = (measureIds: Set<string>) => (r: Substitution) =>
  r.measureId && measureIds.has(r.measureId) ? { ...r, measureId: null, quantity: r.grams, gramsOverride: false } : r;

export const foodsRouter = createTRPCRouter({
  /** Busca do construtor: sem acento, com erro de digitação, TACO aprovada + próprios. */
  search: nutritionistProcedure.input(foodSearchInputSchema).query(async ({ ctx, input }) => {
    const rows = await searchFoodRows(ctx.db, ctx.nutritionistId, input.query, input.limit);
    return withMeasures(ctx.db, ctx.nutritionistId, rows);
  }),

  /** Catálogo paginado ("carregar mais"): sem busca, em ordem alfabética; com busca, por relevância. */
  catalog: nutritionistProcedure
    .input(
      z.object({
        query: z.string().max(100).optional(),
        source: z.enum(["taco", "proprio"]).optional(),
        /** `null` = só alimentos sem grupo. */
        group: z.string().max(80).nullable().optional(),
        cursor: z.number().int().min(0).max(10_000).optional(),
        limit: z.number().int().min(1).max(100).default(50),
      }),
    )
    .query(async ({ ctx, input }) => {
      const terms = termsOf(input.query);
      const where = and(
        visibleFood(ctx.nutritionistId),
        input.source === "taco" ? isNull(foods.ownerId) : input.source === "proprio" ? eq(foods.ownerId, ctx.nutritionistId) : undefined,
        input.group === null ? isNull(foods.category) : input.group !== undefined ? eq(foods.category, input.group) : undefined,
        matchTerms(terms),
      );
      const offset = input.cursor ?? 0;
      const read = (db: DbExecutor) =>
        Promise.all([
          db
            .select()
            .from(foods)
            .where(where)
            .orderBy(...(terms.length ? byRelevance(terms) : byName))
            .limit(input.limit + 1)
            .offset(offset),
          db.select({ n: count() }).from(foods).where(where),
        ]);
      const [rows, [total]] = terms.length ? await withWordSimilarity(ctx.db, read) : await read(ctx.db);
      const page = rows.slice(0, input.limit);
      return {
        items: await withMeasures(ctx.db, ctx.nutritionistId, page),
        nextCursor: rows.length > input.limit ? offset + input.limit : null,
        total: total?.n ?? 0,
      };
    }),

  /** Contagens do catálogo e grupos (TACO + os usados nos alimentos próprios). */
  overview: nutritionistProcedure.query(async ({ ctx }) => {
    const nid = ctx.nutritionistId;
    const [[counts], [own], ownGroups] = await Promise.all([
      ctx.db
        .select({
          taco: count(),
          pending: sql<number>`count(*) filter (where ${foods.status} <> 'approved')`.mapWith(Number),
        })
        .from(foods)
        .where(isNull(foods.ownerId)),
      ctx.db
        .select({ n: count() })
        .from(foods)
        .where(and(eq(foods.ownerId, nid), isNull(foods.deletedAt))),
      ctx.db
        .selectDistinct({ group: foods.category })
        .from(foods)
        .where(and(eq(foods.ownerId, nid), isNull(foods.deletedAt), isNotNull(foods.category))),
    ]);
    const extra = ownGroups
      .map((g) => g.group as string)
      .filter((g) => !TACO_GROUPS.includes(g))
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    return {
      taco: counts?.taco ?? 0,
      own: own?.n ?? 0,
      pending: counts?.pending ?? 0,
      groups: [...TACO_GROUPS, ...extra],
    };
  }),

  /** Alimento (TACO, inclusive em reavaliação, ou próprio não excluído) e os planos que o usam. */
  get: nutritionistProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const [row] = await ctx.db
      .select()
      .from(foods)
      .where(
        and(
          eq(foods.id, input.id),
          or(isNull(foods.ownerId), and(eq(foods.ownerId, ctx.nutritionistId), isNull(foods.deletedAt))),
        ),
      )
      .limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Alimento não encontrado." });
    const [[food], usage] = await Promise.all([
      withMeasures(ctx.db, ctx.nutritionistId, [row]),
      ctx.db
        .select({ id: plans.id, title: plans.title, status: plans.status, patientName: patients.name })
        .from(plans)
        .innerJoin(patients, eq(patients.id, plans.patientId))
        .where(and(eq(plans.nutritionistId, ctx.nutritionistId), usesFood(row.id)))
        .orderBy(desc(plans.updatedAt)),
    ]);
    return { food: food!, usage: { plans: usage.map((p) => ({ ...p, status: toDomainPlanStatus(p.status) })) } };
  }),

  /** Alimentos de um documento (rascunho, versão ou modelo). Excluídos não voltam: o item mostra "alimento removido". */
  byIds: nutritionistProcedure.input(z.object({ ids: z.array(z.string().max(64)).max(300) })).query(({ ctx, input }) =>
    foodsByIds(ctx.db, ctx.nutritionistId, input.ids),
  ),

  /** Até 5 alimentos usados por último nos planos editados recentemente. */
  recent: nutritionistProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({ content: plans.content, updatedAt: plans.updatedAt })
      .from(plans)
      .where(eq(plans.nutritionistId, ctx.nutritionistId))
      .orderBy(desc(plans.updatedAt))
      .limit(10);
    const ids = recentFoodIds(
      rows.map((r) => ({ meals: r.content.meals, updatedAt: r.updatedAt.toISOString() })),
      10,
    );
    const found = new Map((await foodsByIds(ctx.db, ctx.nutritionistId, ids)).map((f) => [f.id, f]));
    return ids
      .map((id) => found.get(id))
      .filter((f): f is Food => f !== undefined && f.status === "ativo")
      .slice(0, 5);
  }),

  createOwn: nutritionistProcedure.input(ownFoodSchema).mutation(async ({ ctx, input }) => {
    if (hasDuplicateNames(input.measures.map((m) => m.label))) measureNameError();
    return ctx.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(foods)
        .values({ ...foodValues(input), source: "nutritionist", status: "approved", ownerId: ctx.nutritionistId })
        .returning({ id: foods.id });
      if (input.measures.length) {
        await tx.insert(householdMeasures).values(
          input.measures.map((m) => ({
            foodId: row!.id,
            ownerId: ctx.nutritionistId,
            label: m.label,
            plural: m.plural || m.label,
            grams: m.grams,
            source: "nutritionist" as const,
            reviewed: true,
          })),
        );
      }
      return { id: row!.id };
    });
  }),

  /**
   * Atualiza o alimento próprio. Medidas com `id` existente são atualizadas (mesmo id), as sem `id` são
   * criadas e as que saíram são removidas. Rascunhos: gramas recalculados ou item passado para gramas.
   */
  updateOwn: nutritionistProcedure.input(z.object({ id: z.uuid(), data: ownFoodSchema })).mutation(async ({ ctx, input }) => {
    const nid = ctx.nutritionistId;
    if (hasDuplicateNames(input.data.measures.map((m) => m.label))) measureNameError();
    return ctx.db.transaction(async (tx) => {
      await assertOwnFood(tx, nid, input.id);
      const old = await tx
        .select()
        .from(householdMeasures)
        .where(and(eq(householdMeasures.foodId, input.id), eq(householdMeasures.ownerId, nid)));
      const oldById = new Map(old.map((m) => [m.id, m]));
      await tx.update(foods).set(foodValues(input.data)).where(eq(foods.id, input.id));

      const kept = new Set<string>();
      const changed: { id: string; grams: number }[] = [];
      for (const m of input.data.measures) {
        const prev = m.id ? oldById.get(m.id) : undefined;
        const values = { label: m.label, plural: m.plural || m.label, grams: m.grams, reviewed: true };
        if (prev) {
          kept.add(prev.id);
          if (prev.grams !== m.grams) changed.push({ id: prev.id, grams: m.grams });
          await tx.update(householdMeasures).set(values).where(eq(householdMeasures.id, prev.id));
        } else {
          await tx.insert(householdMeasures).values({ ...values, foodId: input.id, ownerId: nid, source: "nutritionist" });
        }
      }
      const removed = new Set(old.filter((m) => !kept.has(m.id)).map((m) => m.id));
      for (const id of removed) await tx.delete(householdMeasures).where(eq(householdMeasures.id, id));

      if (changed.length || removed.size) {
        const toGrams = toGramsRow(removed);
        const recalcs = changed.map((c) => recalcRow(c.id, c.grams));
        await rewriteDrafts(tx, nid, input.id, (r) => toGrams(recalcs.reduce((row, fix) => fix(row), r)));
      }
      return { id: input.id };
    });
  }),

  /** Exclusão lógica: some do catálogo; rascunhos mostram "alimento removido"; versões publicadas não mudam. */
  deleteOwn: nutritionistProcedure.input(z.object({ id: z.uuid() })).mutation(async ({ ctx, input }) => {
    await assertOwnFood(ctx.db, ctx.nutritionistId, input.id);
    await ctx.db.update(foods).set({ deletedAt: new Date() }).where(eq(foods.id, input.id));
    return { id: input.id };
  }),

  measures: createTRPCRouter({
    /** Medida própria num alimento visível (TACO ou próprio). Vale só para este nutricionista. */
    add: nutritionistProcedure
      .input(z.object({ foodId: z.uuid(), label, plural, grams: measureGrams }))
      .mutation(async ({ ctx, input }) => {
        await assertVisibleFood(ctx.db, ctx.nutritionistId, input.foodId);
        if (await measureNameTaken(ctx.db, ctx.nutritionistId, input.foodId, input.label)) measureNameError();
        const [row] = await ctx.db
          .insert(householdMeasures)
          .values({
            foodId: input.foodId,
            ownerId: ctx.nutritionistId,
            label: input.label,
            plural: input.plural || input.label,
            grams: input.grams,
            source: "nutritionist",
            reviewed: true,
          })
          .returning({ id: householdMeasures.id });
        return { id: row!.id };
      }),

    /** Edita nome, plural e gramas (marca como conferida) e recalcula os rascunhos que usam a medida. */
    update: nutritionistProcedure
      .input(z.object({ id: z.uuid(), label, plural, grams: measureGrams }))
      .mutation(({ ctx, input }) =>
        ctx.db.transaction(async (tx) => {
          const m = await assertOwnMeasure(tx, ctx.nutritionistId, input.id);
          if (await measureNameTaken(tx, ctx.nutritionistId, m.foodId, input.label, m.id)) measureNameError();
          await tx
            .update(householdMeasures)
            .set({ label: input.label, plural: input.plural || input.label, grams: input.grams, reviewed: true })
            .where(eq(householdMeasures.id, m.id));
          await rewriteDrafts(tx, ctx.nutritionistId, m.foodId, recalcRow(m.id, input.grams));
          return { id: m.id };
        }),
      ),

    /** Confirma ou corrige os gramas (marca como conferida) e recalcula os rascunhos. */
    review: nutritionistProcedure.input(z.object({ id: z.uuid(), grams: measureGrams })).mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const m = await assertOwnMeasure(tx, ctx.nutritionistId, input.id);
        await tx.update(householdMeasures).set({ grams: input.grams, reviewed: true }).where(eq(householdMeasures.id, m.id));
        await rewriteDrafts(tx, ctx.nutritionistId, m.foodId, recalcRow(m.id, input.grams));
        return { id: m.id };
      }),
    ),

    /** Remove a medida; itens de rascunho que a usavam passam para gramas. */
    remove: nutritionistProcedure.input(z.object({ id: z.uuid() })).mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const m = await assertOwnMeasure(tx, ctx.nutritionistId, input.id);
        await tx.delete(householdMeasures).where(eq(householdMeasures.id, m.id));
        const affectedDrafts = await rewriteDrafts(tx, ctx.nutritionistId, m.foodId, toGramsRow(new Set([m.id])));
        return { affectedDrafts };
      }),
    ),
  }),
});
