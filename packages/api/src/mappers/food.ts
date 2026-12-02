import type { Food, HouseholdMeasure } from "@nutrindo/core";
import type { Food as FoodRow, HouseholdMeasureRow } from "@nutrindo/db";

export function toDomainMeasure(row: HouseholdMeasureRow): HouseholdMeasure {
  return {
    id: row.id,
    label: row.label,
    plural: row.plural,
    grams: row.grams,
    source: row.source === "pof" ? "pof" : "nutricionista",
    reviewed: row.reviewed,
  };
}

/** Alimento do domínio com as medidas visíveis ao nutricionista (de referência e as dele). */
export function toDomainFood(row: FoodRow, measures: HouseholdMeasureRow[]): Food {
  const own = row.source !== "taco";
  return {
    id: row.id,
    name: row.name,
    ...(row.friendlyName ? { friendlyName: row.friendlyName } : {}),
    ...(row.friendlyPlural ? { friendlyPlural: row.friendlyPlural } : {}),
    source: own ? "proprio" : "taco",
    ...(row.tacoCode ? { tacoCode: Number(row.tacoCode) } : {}),
    group: row.category,
    per100g: { kcal: row.energyKcal, proteinG: row.proteinG, carbsG: row.carbsG, fatG: row.fatG, fiberG: row.fiberG },
    ...(row.referenceGrams != null ? { referenceGrams: row.referenceGrams } : {}),
    measures: measures.map(toDomainMeasure),
    status: row.status === "approved" ? "ativo" : "pendente",
    ...(own ? { createdAt: row.createdAt.toISOString() } : {}),
  };
}
