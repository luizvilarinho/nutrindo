import { type DraftContent, type Food, mealFoodIds, type PlanItem, type Substitution } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { DbExecutor } from "./db";
import { toDomainFood } from "./mappers/food";

// Leituras de alimentos com as medidas visíveis ao nutricionista e a reescrita dos rascunhos
// quando uma medida própria muda.

const { foods, householdMeasures, plans } = schema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** TACO aprovado ou próprio do nutricionista, sem os excluídos. */
export function visibleFood(nutritionistId: string): SQL {
  return or(and(isNull(foods.ownerId), eq(foods.status, "approved")), and(eq(foods.ownerId, nutritionistId), isNull(foods.deletedAt)))!;
}

/** Medidas de referência e as do nutricionista, por alimento (referência primeiro, depois por criação). */
async function measuresByFood(db: DbExecutor, nutritionistId: string, foodIds: string[]) {
  const map = new Map<string, (typeof householdMeasures.$inferSelect)[]>();
  if (foodIds.length === 0) return map;
  const rows = await db
    .select()
    .from(householdMeasures)
    .where(
      and(
        inArray(householdMeasures.foodId, foodIds),
        or(isNull(householdMeasures.ownerId), eq(householdMeasures.ownerId, nutritionistId)),
      ),
    )
    .orderBy(sql`${householdMeasures.ownerId} is not null`, asc(householdMeasures.createdAt), asc(householdMeasures.id));
  for (const r of rows) {
    const list = map.get(r.foodId) ?? [];
    list.push(r);
    map.set(r.foodId, list);
  }
  return map;
}

/** Alimentos do domínio (com medidas) para as linhas já filtradas. */
export async function withMeasures(db: DbExecutor, nutritionistId: string, rows: (typeof foods.$inferSelect)[]): Promise<Food[]> {
  const measures = await measuresByFood(
    db,
    nutritionistId,
    rows.map((r) => r.id),
  );
  return rows.map((r) => toDomainFood(r, measures.get(r.id) ?? []));
}

/** Alimentos visíveis pelos ids (os inexistentes, alheios e excluídos ficam de fora). */
export async function foodsByIds(db: DbExecutor, nutritionistId: string, ids: string[]): Promise<Food[]> {
  const valid = Array.from(new Set(ids.filter((id) => UUID.test(id))));
  if (valid.length === 0) return [];
  const rows = await db
    .select()
    .from(foods)
    .where(and(inArray(foods.id, valid), visibleFood(nutritionistId)));
  return withMeasures(db, nutritionistId, rows);
}

export async function foodsMap(db: DbExecutor, nutritionistId: string, ids: string[]): Promise<Map<string, Food>> {
  return new Map((await foodsByIds(db, nutritionistId, ids)).map((f) => [f.id, f]));
}

/** Ids dos alimentos de itens, substituições e opções. */
export function contentFoodIds(content: Pick<DraftContent, "meals">): string[] {
  return mealFoodIds(content.meals);
}

/** Aplica `fix` a cada item e substituição do documento (Opção 1 e demais opções). */
export function mapContentRows<C extends Pick<DraftContent, "meals">>(content: C, fix: (row: Substitution) => Substitution): C {
  const fixItem = (i: PlanItem): PlanItem => ({ ...i, ...fix(i), substitutions: i.substitutions.map(fix) });
  return {
    ...content,
    meals: content.meals.map((m) => ({
      ...m,
      items: m.items.map(fixItem),
      options: m.options.map((o) => ({ ...o, items: o.items.map(fixItem) })),
    })),
  };
}

/** O documento usa o alimento (em item, substituição ou opção). */
export function usesFood(foodId: string): SQL {
  return sql`jsonb_path_exists(${plans.content}, '$.**.foodId ? (@ == $id)', jsonb_build_object('id', ${foodId}::text))`;
}

/**
 * Reescreve, na transação, os rascunhos do nutricionista que usam o alimento. Cada rascunho
 * alterado ganha uma revisão nova (a aba aberta recarrega ou recebe o aviso de conflito).
 * Devolve quantos rascunhos mudaram.
 */
export async function rewriteDrafts(
  tx: DbExecutor,
  nutritionistId: string,
  foodId: string,
  fix: (row: Substitution) => Substitution,
): Promise<number> {
  const drafts = await tx
    .select({ id: plans.id, content: plans.content, revision: plans.revision })
    .from(plans)
    .where(and(eq(plans.nutritionistId, nutritionistId), eq(plans.status, "draft"), usesFood(foodId)))
    // Travados na mesma ordem de quem muda os textos do plano (`relinkDrafts` e `updateDraftTexts`).
    .orderBy(plans.id)
    .for("update");
  let changed = 0;
  for (const d of drafts) {
    const content = mapContentRows(d.content, (r) => (r.foodId === foodId ? fix(r) : r));
    if (JSON.stringify(content) === JSON.stringify(d.content)) continue;
    await tx
      .update(plans)
      .set({ content, revision: sql`${plans.revision} + 1` })
      .where(eq(plans.id, d.id));
    changed++;
  }
  return changed;
}
