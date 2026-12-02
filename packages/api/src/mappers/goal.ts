import type { PatientGoal } from "@nutrindo/core";
import type { PatientGoalRow } from "@nutrindo/db";

export function toDomainGoal(row: PatientGoalRow): PatientGoal {
  return {
    id: row.id,
    patientId: row.patientId,
    createdAt: row.createdAt.toISOString(),
    kcal: row.kcal,
    proteinG: row.proteinG,
    carbsG: row.carbsG,
    fatG: row.fatG,
    fiberG: row.fiberG,
    macroInputMode: row.macroInputMode,
    ...(row.macroPct ? { macroPct: row.macroPct } : {}),
    referenceWeightKg: row.referenceWeightKg,
    source: row.source,
    ...(row.formula ? { formula: row.formula } : {}),
  };
}
