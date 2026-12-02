import { TRPCError } from "@trpc/server";
import { schema } from "@nutrindo/db";
import { and, eq, isNull, or } from "drizzle-orm";
import type { DbExecutor } from "./db";

const { foods, householdMeasures, patients, plans, templates } = schema;

// Recurso de outro nutricionista ou inexistente responde NOT_FOUND (nunca FORBIDDEN),
// para não revelar que existe. Cada função devolve a linha encontrada.

function notFound(message: string): never {
  throw new TRPCError({ code: "NOT_FOUND", message });
}

export async function assertOwnPatient(tx: DbExecutor, nutritionistId: string, patientId: string) {
  const [row] = await tx
    .select()
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.nutritionistId, nutritionistId)))
    .limit(1);
  return row ?? notFound("Paciente não encontrado.");
}

export async function assertOwnPlan(tx: DbExecutor, nutritionistId: string, planId: string) {
  const [row] = await tx
    .select()
    .from(plans)
    .where(and(eq(plans.id, planId), eq(plans.nutritionistId, nutritionistId)))
    .limit(1);
  return row ?? notFound("Plano não encontrado.");
}

export async function assertOwnTemplate(tx: DbExecutor, nutritionistId: string, templateId: string) {
  const [row] = await tx
    .select()
    .from(templates)
    .where(and(eq(templates.id, templateId), eq(templates.nutritionistId, nutritionistId)))
    .limit(1);
  return row ?? notFound("Modelo não encontrado.");
}

/** Alimento que o nutricionista pode ver: TACO aprovado ou próprio (o excluído só com `includeDeleted`). */
export async function assertVisibleFood(
  tx: DbExecutor,
  nutritionistId: string,
  foodId: string,
  options: { includeDeleted?: boolean } = {},
) {
  const own = options.includeDeleted
    ? eq(foods.ownerId, nutritionistId)
    : and(eq(foods.ownerId, nutritionistId), isNull(foods.deletedAt));
  const [row] = await tx
    .select()
    .from(foods)
    .where(and(eq(foods.id, foodId), or(and(isNull(foods.ownerId), eq(foods.status, "approved")), own)))
    .limit(1);
  return row ?? notFound("Alimento não encontrado.");
}

/** Alimento próprio e não excluído (para editar ou excluir). */
export async function assertOwnFood(tx: DbExecutor, nutritionistId: string, foodId: string) {
  const [row] = await tx
    .select()
    .from(foods)
    .where(and(eq(foods.id, foodId), eq(foods.ownerId, nutritionistId), isNull(foods.deletedAt)))
    .limit(1);
  return row ?? notFound("Alimento não encontrado.");
}

/** Medida caseira criada pelo próprio nutricionista. */
export async function assertOwnMeasure(tx: DbExecutor, nutritionistId: string, measureId: string) {
  const [row] = await tx
    .select()
    .from(householdMeasures)
    .where(and(eq(householdMeasures.id, measureId), eq(householdMeasures.ownerId, nutritionistId)))
    .limit(1);
  return row ?? notFound("Medida não encontrada.");
}
