import type { CarePackage } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, count, eq, inArray, isNotNull, isNull, sum } from "drizzle-orm";
import type { DbExecutor } from "./db";
import { toDomainCarePackage } from "./mappers/care";

const { carePackages, carePayments, careSessions } = schema;

/**
 * Contratações de vários pacientes com o saldo calculado: três consultas em lote, nunca uma por paciente.
 * `onlyOpen`: sem as encerradas e as anuladas (lista e resumo).
 */
export async function loadCarePackages(
  db: DbExecutor,
  patientIds: string[],
  { onlyOpen }: { onlyOpen: boolean },
): Promise<Map<string, CarePackage[]>> {
  const map = new Map<string, CarePackage[]>(patientIds.map((id) => [id, []]));
  if (patientIds.length === 0) return map;
  const wanted = and(inArray(carePackages.patientId, patientIds), onlyOpen ? and(isNull(carePackages.closedAt), isNull(carePackages.voidedAt)) : undefined);
  const [rows, paid, used] = await Promise.all([
    db.select().from(carePackages).where(wanted).orderBy(asc(carePackages.contractedOn), asc(carePackages.createdAt)),
    db
      .select({ packageId: carePayments.packageId, kind: carePayments.kind, cents: sum(carePayments.amountCents).mapWith(Number) })
      .from(carePayments)
      .innerJoin(carePackages, eq(carePackages.id, carePayments.packageId))
      .where(and(wanted, isNull(carePayments.voidedAt)))
      .groupBy(carePayments.packageId, carePayments.kind),
    db
      .select({ packageId: careSessions.packageId, count: count() })
      .from(careSessions)
      .where(and(inArray(careSessions.patientId, patientIds), isNotNull(careSessions.packageId), isNull(careSessions.voidedAt)))
      .groupBy(careSessions.packageId),
  ]);
  const cents = new Map(paid.map((p) => [`${p.packageId}|${p.kind}`, p.cents]));
  const sessions = new Map(used.map((u) => [u.packageId, u.count]));
  for (const row of rows) {
    const totals = {
      paidCents: cents.get(`${row.id}|payment`) ?? 0,
      refundedCents: cents.get(`${row.id}|refund`) ?? 0,
      usedSessions: sessions.get(row.id) ?? 0,
    };
    map.get(row.patientId)?.push(toDomainCarePackage(row, totals));
  }
  return map;
}
