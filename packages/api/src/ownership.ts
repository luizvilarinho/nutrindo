import { TRPCError } from "@trpc/server";
import type { CarePackage } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, eq, isNull, or } from "drizzle-orm";
import { loadCarePackages } from "./care-data";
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

/**
 * Trava o paciente até o commit, já conferindo o dono: dois lançamentos dele ao mesmo tempo (duas abas) entram
 * um depois do outro. `no key update` não bloqueia quem só referencia o paciente (check-in, plano).
 */
export async function lockOwnPatient(tx: DbExecutor, nutritionistId: string, patientId: string): Promise<void> {
  const [row] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.nutritionistId, nutritionistId)))
    .for("no key update");
  if (!row) notFound("Paciente não encontrado.");
}

/** Contratação do paciente, com o saldo calculado. O dono é conferido antes, pelo paciente. */
export async function assertPatientPackage(tx: DbExecutor, patientId: string, packageId: string): Promise<CarePackage> {
  const packages = (await loadCarePackages(tx, [patientId], { onlyOpen: false })).get(patientId) ?? [];
  return packages.find((p) => p.id === packageId) ?? notFound("Contratação não encontrada.");
}

export async function assertOwnPlan(tx: DbExecutor, nutritionistId: string, planId: string) {
  const [row] = await tx
    .select()
    .from(plans)
    .where(and(eq(plans.id, planId), eq(plans.nutritionistId, nutritionistId)))
    .limit(1);
  return row ?? notFound("Plano não encontrado.");
}

/** Modelo próprio (para renomear, descrever ou excluir). */
export async function assertOwnTemplate(tx: DbExecutor, nutritionistId: string, templateId: string) {
  const [row] = await tx
    .select()
    .from(templates)
    .where(and(eq(templates.id, templateId), eq(templates.nutritionistId, nutritionistId)))
    .limit(1);
  return row ?? notFound("Modelo não encontrado.");
}

/** Modelo que o nutricionista pode usar: próprio ou pronto do Nutrindo (sem dono). */
export async function assertVisibleTemplate(tx: DbExecutor, nutritionistId: string, templateId: string) {
  const [row] = await tx
    .select()
    .from(templates)
    .where(and(eq(templates.id, templateId), or(eq(templates.nutritionistId, nutritionistId), isNull(templates.nutritionistId))))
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
