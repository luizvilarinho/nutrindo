import {
  addDays,
  APP_TIME_ZONE,
  dayStatus,
  firstPublishedAt,
  matchesText,
  monthDays,
  normalize,
  pastMonthSchema,
  toISODateIn,
  todayActivity,
  todayIn,
  weekdayIndex,
  type Dashboard,
  type DayStatus,
} from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { toDomainCheckIn, toDomainCheckInStatus } from "../mappers/check-in";
import { loadMonthOverview } from "../month-data";
import { assertOwnPatient } from "../ownership";
import { adherenceOf, dietScheduleOf, loadCheckInsSince, loadPlanHeads } from "../patient-data";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";
import { searchFoodRows } from "./foods";
import { loadPatientRows } from "./patients";

// Acompanhamento de um paciente pelo nutricionista. "Hoje" e a virada do dia em São Paulo.

const { checkIns, patients } = schema;

/** Resultados de cada grupo na busca global. */
const SEARCH_LIMIT = 5;

/** Semana (segunda a domingo) da data. */
export function weekOf(isoDate: string): string[] {
  const monday = addDays(isoDate, -weekdayIndex(isoDate));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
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
        loadPlanHeads(ctx.db, [input.patientId], true),
        ctx.db
          .select({ date: checkIns.date, status: checkIns.status })
          .from(checkIns)
          .where(and(eq(checkIns.patientId, input.patientId), gte(checkIns.date, grid[0]!), lte(checkIns.date, grid[grid.length - 1]!))),
      ]);
      const heads = plans.get(input.patientId) ?? [];
      const firstAt = firstPublishedAt(heads);
      const { hasDietOn } = dietScheduleOf(heads);
      return grid.map((date) => ({
        date,
        status: dayStatus({
          date,
          checkIns: rows.filter((r) => r.date === date).map((r) => ({ status: toDomainCheckInStatus(r.status) })),
          firstPublishedAt: firstAt,
          hasDiet: hasDietOn(date),
          now,
          tz: APP_TIME_ZONE,
        }),
      }));
    }),
  /** Início: indicadores, quem precisa de atenção, rascunhos e atividade de hoje (mesmas linhas da lista). */
  dashboard: nutritionistProcedure.query(async ({ ctx }): Promise<Dashboard> => {
    const now = new Date();
    const { settings, patients: patientRows, plansById, recentById, rows, attention } = await loadPatientRows(ctx.db, ctx.nutritionistId, now);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const active = rows.filter((r) => r.active);
    const month = todayIn(APP_TIME_ZONE, now).slice(0, 7);
    const newThisMonth = patientRows.filter((p) => p.active && toISODateIn(p.createdAt, APP_TIME_ZONE).slice(0, 7) === month).length;

    // Soma dos ativos: registro = registradas ÷ previstas; seguidas = (segui + 0,5 × em parte) ÷ registradas.
    let followed = 0;
    let checkInCount = 0;
    let registered = 0;
    let expected = 0;
    for (const r of active) {
      const a = r.adherence7;
      followed += a.followed + 0.5 * a.partial;
      checkInCount += a.checkIns;
      if (a.expected) {
        registered += Math.min(a.checkIns, a.expected);
        expected += a.expected;
      }
    }

    const allPlans = [...plansById.values()].flat();
    const drafts = allPlans
      .filter((p) => p.status === "rascunho" && byId.get(p.patientId)?.active)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      hasPatients: rows.length > 0,
      hasActive: active.length > 0,
      stats: {
        active: active.length,
        newThisMonth,
        followedPct: checkInCount ? (followed / checkInCount) * 100 : null,
        coverage: expected ? (registered / expected) * 100 : null,
        drafts: drafts.length,
        firstPlanDrafts: drafts.filter((d) => byId.get(d.patientId)?.currentPlan === null).length,
        withoutCheckIn: attention.filter((e) => e.reason === "sem-checkin").length,
        inactivityDays: settings.inactivityDays,
      },
      attention: attention.map((e) => {
        const r = byId.get(e.patient)!;
        return { ...e, patient: { id: r.id, name: r.name, phone: r.phone, active: r.active, invite: r.invite }, adherence7: r.adherence7 };
      }),
      drafts: drafts.map((d) => ({ id: d.id, title: d.title, updatedAt: d.updatedAt, patientName: byId.get(d.patientId)!.name })),
      today: todayActivity({
        checkIns: [...recentById.values()].flat(),
        plans: allPlans.map((p) => ({ id: p.id, patientId: p.patientId, firstOpenedAt: p.firstOpenedAt })),
        patients: new Map(rows.map((r) => [r.id, { id: r.id, name: r.name }])),
        now,
        tz: APP_TIME_ZONE,
      }),
    };
  }),

  /** Tela do mês: números somando todos os pacientes, recebimentos e, no mês atual, o que falta receber. */
  month: nutritionistProcedure.input(z.object({ month: pastMonthSchema })).query(({ ctx, input }) => loadMonthOverview(ctx.db, ctx.nutritionistId, input.month)),

  /** Busca global: pacientes da nutricionista pelo nome e alimentos (mesma busca do construtor). */
  search: nutritionistProcedure.input(z.object({ query: z.string().max(100) })).query(async ({ ctx, input }) => {
    if (!normalize(input.query)) return { patients: [], foods: [] };
    const [patientRows, foodRows] = await Promise.all([
      ctx.db
        .select({ id: patients.id, name: patients.name, active: patients.active, objective: patients.objective })
        .from(patients)
        .where(eq(patients.nutritionistId, ctx.nutritionistId))
        .orderBy(asc(patients.name)),
      searchFoodRows(ctx.db, ctx.nutritionistId, input.query, SEARCH_LIMIT),
    ]);
    return {
      patients: patientRows.filter((p) => matchesText(p.name, input.query)).slice(0, SEARCH_LIMIT),
      foods: foodRows.map((f) => ({
        id: f.id,
        name: f.name,
        source: f.source === "taco" ? ("taco" as const) : ("proprio" as const),
        kcal: f.energyKcal,
      })),
    };
  }),
});
