import { foodSearchInputSchema } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, eq, ilike } from "drizzle-orm";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

const { foods } = schema;

/** Escapa curingas do LIKE para a busca tratar o texto do usuário literalmente. */
function escapeLike(s: string) {
  return s.replace(/[\%_]/g, (c) => `\${c}`);
}

export const foodsRouter = createTRPCRouter({
  // Busca simples por nome. Quando a TACO for importada, troca por pg_trgm + unaccent.
  search: nutritionistProcedure.input(foodSearchInputSchema).query(({ ctx, input }) =>
    ctx.db
      .select({
        id: foods.id,
        name: foods.name,
        category: foods.category,
        energyKcal: foods.energyKcal,
        proteinG: foods.proteinG,
        carbsG: foods.carbsG,
        fatG: foods.fatG,
      })
      .from(foods)
      .where(
        and(eq(foods.status, "approved"), ilike(foods.name, `%${escapeLike(input.query)}%`)),
      )
      .orderBy(asc(foods.name))
      .limit(input.limit),
  ),
});
