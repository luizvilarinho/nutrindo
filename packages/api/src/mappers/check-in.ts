import type { CheckIn } from "@nutrindo/core";
import type { CheckInRow } from "@nutrindo/db";

const STATUS = { followed: "segui", partial: "parcial", missed: "nao" } as const;

export function toDomainCheckInStatus(status: CheckInRow["status"]): CheckIn["status"] {
  return STATUS[status];
}

const DB_STATUS = { segui: "followed", parcial: "partial", nao: "missed" } as const;

export function toDbCheckInStatus(status: CheckIn["status"]): CheckInRow["status"] {
  return DB_STATUS[status];
}

/** `at` é a última alteração do check-in. */
export function toDomainCheckIn(row: CheckInRow): CheckIn {
  return {
    id: row.id,
    patientId: row.patientId,
    planId: row.planId,
    mealId: row.mealId,
    mealName: row.mealName,
    date: row.date,
    status: STATUS[row.status],
    note: row.note,
    at: row.updatedAt.toISOString(),
  };
}
