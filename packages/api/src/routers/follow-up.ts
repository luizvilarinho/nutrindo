import { addDays, APP_TIME_ZONE, dayStatus, firstPublishedAt, monthDays, todayIn, type DayStatus } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { toDomainCheckIn, toDomainCheckInStatus } from "../mappers/check-in";
import { assertOwnPatient } from "../ownership";
import { adherenceOf, loadCheckInsSince, loadPlanHeads } from "../patient-data";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

// Acompanhamento de um paciente pelo nutricionista. "Hoje" e a virada do dia em São Paulo.

const { checkIns } = schema;

/** Segunda-feira (0) a domingo (6) de uma data "AAAA-MM-DD". */
function weekdayIndex(isoDate: string): number {
  return (new Date(`${isoDate}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** Dias da grade do mês: semanas de segunda a domingo que cobrem o mês inteiro. */
export function calendarGrid(month: string): string[] {
  const days = monthDays(month);
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const start = addDays(first, -weekdayIndex(first));
  const end = addDays(last, 6 - weekdayIndex(last));
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export const followUpRouter = createTRPCRouter({
  adherence: nutritionistProcedure
    .input(z.object({ patientId: z.uuid(), days: z.union([z.literal(7), z.literal(30)]) }))
    .query(async ({ ctx, input }) => {
      await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
      const now = new Date();
      const ids = [input.patientId];
      const [plans, recent] = await Promise.all([
        loadPlanHeads(ctx.db, ids),
        loadCheckInsSince(ctx.db, ids, addDays(todayIn(APP_TIME_ZONE, now), -(input.days - 1))),
      ]);
      return adherenceOf(plans.get(input.patientId) ?? [], recent.get(input.patientId) ?? [], input.days, now);
    }),

  /** Todos os check-ins do paciente, do mais recente para o mais antigo. */
  checkIns: nutritionistProcedure.input(z.object({ patientId: z.uuid() })).query(async ({ ctx, input }) => {
    await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
    const rows = await ctx.db.select().from(checkIns).where(eq(checkIns.patientId, input.patientId)).orderBy(desc(checkIns.updatedAt));
    return rows.map(toDomainCheckIn);
  }),

  /** Estado de cada dia da grade do mês (inclui os dias dos meses vizinhos que completam as semanas). */
  calendar: nutritionistProcedure
    .input(z.object({ patientId: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }))
    .query(async ({ ctx, input }): Promise<{ date: string; status: DayStatus }[]> => {
      await assertOwnPatient(ctx.db, ctx.nutritionistId, input.patientId);
      const now = new Date();
      const grid = calendarGrid(input.month);
      const [plans, rows] = await Promise.all([
        loadPlanHeads(ctx.db, [input.patientId]),
        ctx.db
          .select({ date: checkIns.date, status: checkIns.status })
          .from(checkIns)
          .where(and(eq(checkIns.patientId, input.patientId), gte(checkIns.date, grid[0]!), lte(checkIns.date, grid[grid.length - 1]!))),
      ]);
      const firstAt = firstPublishedAt(plans.get(input.patientId) ?? []);
      return grid.map((date) => ({
        date,
        status: dayStatus({
          date,
          checkIns: rows.filter((r) => r.date === date).map((r) => ({ status: toDomainCheckInStatus(r.status) })),
          firstPublishedAt: firstAt,
          now,
          tz: APP_TIME_ZONE,
        }),
      }));
    }),
});
