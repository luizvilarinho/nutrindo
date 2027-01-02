import { addDays, APP_TIME_ZONE, careSummary, monthDays, monthSummary, toMonthIn, type MonthOverview } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, desc, eq, gte, isNull, lt, lte } from "drizzle-orm";
import { loadCarePackages } from "./care-data";
import type { DbExecutor } from "./db";
import { toMonthPayment, toMonthSession } from "./mappers/care";

const { carePackages, carePayments, careSessions, patients, plans } = schema;

/**
 * Números do mês somando todos os pacientes, inclusive os inativos, e a lista de recebimentos (tela e planilha).
 * O que falta receber é uma foto de hoje: só vem no mês atual.
 */
export async function loadMonthOverview(db: DbExecutor, nutritionistId: string, month: string): Promise<MonthOverview> {
  const days = monthDays(month);
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const own = await db
    .select({ id: patients.id, createdAt: patients.createdAt })
    .from(patients)
    .where(eq(patients.nutritionistId, nutritionistId));
  const isCurrent = month === toMonthIn(new Date(), APP_TIME_ZONE);
  const [paymentRows, sessionRows, planRows, openPackages] = await Promise.all([
    db
      .select({
        id: carePayments.id,
        paidOn: carePayments.paidOn,
        kind: carePayments.kind,
        method: carePayments.method,
        amountCents: carePayments.amountCents,
        patientId: patients.id,
        patientName: patients.name,
      })
      .from(carePayments)
      .innerJoin(carePackages, eq(carePackages.id, carePayments.packageId))
      .innerJoin(patients, eq(patients.id, carePackages.patientId))
      .where(
        and(
          eq(patients.nutritionistId, nutritionistId),
          isNull(carePayments.voidedAt),
          gte(carePayments.paidOn, first),
          lte(carePayments.paidOn, last),
        ),
      )
      .orderBy(desc(carePayments.paidOn), desc(carePayments.createdAt)),
    db
      .select({ occurredOn: careSessions.occurredOn, patientId: careSessions.patientId, outcome: careSessions.outcome })
      .from(careSessions)
      .innerJoin(patients, eq(patients.id, careSessions.patientId))
      .where(
        and(
          eq(patients.nutritionistId, nutritionistId),
          isNull(careSessions.voidedAt),
          gte(careSessions.occurredOn, first),
          lte(careSessions.occurredOn, last),
        ),
      ),
    // São Paulo está atrás do UTC: o intervalo cobre o mês inteiro com sobra, e `monthSummary` corta o excesso.
    db
      .select({ patientId: plans.patientId, publishedAt: plans.publishedAt })
      .from(plans)
      .where(
        and(
          eq(plans.nutritionistId, nutritionistId),
          gte(plans.publishedAt, new Date(`${first}T00:00:00Z`)),
          lt(plans.publishedAt, new Date(`${addDays(last, 2)}T00:00:00Z`)),
        ),
      ),
    isCurrent
      ? loadCarePackages(
          db,
          own.map((p) => p.id),
          { onlyOpen: true },
        )
      : null,
  ]);
  const payments = paymentRows.map(toMonthPayment);
  const due = openPackages && [...openPackages.values()].map((packages) => careSummary(packages).dueCents).filter((cents) => cents > 0);
  return {
    hasPatients: own.length > 0,
    summary: monthSummary(month, { payments, sessions: sessionRows.map(toMonthSession), plans: planRows, patients: own }),
    payments,
    dueToday: due && { cents: due.reduce((sum, cents) => sum + cents, 0), patients: due.length },
  };
}
