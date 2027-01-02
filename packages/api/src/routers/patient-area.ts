import { TRPCError } from "@trpc/server";
import {
  addDays,
  APP_TIME_ZONE,
  canEnterPatientArea,
  dayStatus,
  firstPublishedAt,
  mealsForDate,
  pastMealIds,
  RETRO_DAYS,
  todayIn,
  type PatientHome,
  type PatientProfile,
  type PatientProgress,
} from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, eq, gte, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { authUsers } from "drizzle-orm/supabase";
import { z } from "zod";
import type { DbExecutor } from "../db";
import { toDbCheckInStatus, toDomainCheckIn } from "../mappers/check-in";
import { toDomainConsent } from "../mappers/consent";
import { toDomainNutritionist } from "../mappers/nutritionist";
import { toDomainPlan, toSharedPlan } from "../mappers/plan";
import { adherenceOf, dietScheduleOf, loadPlanHeads } from "../patient-data";
import { authedProcedure, createTRPCRouter, patientProcedure } from "../trpc";
import { calendarGrid, weekOf } from "./follow-up";

// Área do paciente. O vínculo vem da sessão (o aceito mais recente e liberado); o paciente nunca
// informa o `patientId`. "Hoje" e a virada do dia em São Paulo, calculados aqui.

const { checkIns, consents, nutritionists, patients, planReads, plans, profiles } = schema;

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/**
 * Plano publicado do próprio vínculo. De outro paciente, inexistente ou rascunho → NOT_FOUND;
 * arquivado (substituído por outra publicação ou tirado do ar) → BAD_REQUEST.
 */
async function assertCurrentPlan(db: DbExecutor, patientId: string, planId: string) {
  const [row] = await db
    .select()
    .from(plans)
    .where(and(eq(plans.id, planId), eq(plans.patientId, patientId)))
    .limit(1);
  if (!row || row.status === "draft") throw new TRPCError({ code: "NOT_FOUND", message: "Plano não encontrado." });
  if (row.status !== "published") throw new TRPCError({ code: "BAD_REQUEST", message: "Este plano não está mais no ar. Recarregue a página." });
  return row;
}

/** Plano vigente e as versões que estiveram no ar nos dias que ainda aceitam registro. */
async function recentVersions(db: DbExecutor, patientId: string, now: Date) {
  // Um dia de folga: o instante do banco é comparado em UTC, e o dia conta em São Paulo.
  const since = new Date(now.getTime() - (RETRO_DAYS + 2) * 86_400_000);
  const rows = await db
    .select()
    .from(plans)
    .where(and(eq(plans.patientId, patientId), isNotNull(plans.publishedAt), or(eq(plans.status, "published"), gte(plans.archivedAt, since))));
  return rows.map((r) => toDomainPlan(r, null));
}

export const patientAreaRouter = createTRPCRouter({
  /** Plano vigente (versão publicada, congelada) e check-ins de hoje. Sem vínculo ou bloqueado: só o estado. */
  home: authedProcedure.query(async ({ ctx }): Promise<PatientHome> => {
    const links = ctx.viewer.patientLinks;
    const empty = { patientName: ctx.viewer.profile?.fullName ?? "", nutritionistName: "", nutritionistPhone: null, hideNumbers: false, plan: null, hadPlan: false, checkInsToday: [] };
    if (links.length === 0) return { state: "sem-vinculo", ...empty };
    const link = links.find(canEnterPatientArea);
    if (!link) {
      const first = links[0]!;
      return {
        state: "bloqueado",
        block: { reason: first.active ? "sem-aceite" : "inativo", inviteToken: first.active ? first.inviteToken : null },
        ...empty,
        nutritionistName: first.nutritionistName,
      };
    }

    const today = todayIn(APP_TIME_ZONE, new Date());
    const [[patient], [current], todayRows] = await Promise.all([
      ctx.db
        .select({ name: patients.name, hideNumbers: patients.hideNumbers, showNumbersByDefault: nutritionists.showNumbersByDefault, nutritionistPhone: nutritionists.contactPhone })
        .from(patients)
        .innerJoin(nutritionists, eq(nutritionists.userId, patients.nutritionistId))
        .where(eq(patients.id, link.patientId))
        .limit(1),
      ctx.db
        .select({ plan: plans, firstOpenedAt: planReads.firstOpenedAt })
        .from(plans)
        .leftJoin(planReads, and(eq(planReads.planId, plans.id), eq(planReads.patientId, plans.patientId)))
        .where(and(eq(plans.patientId, link.patientId), eq(plans.status, "published")))
        .limit(1),
      ctx.db
        .select()
        .from(checkIns)
        .where(and(eq(checkIns.patientId, link.patientId), eq(checkIns.date, today)))
        .orderBy(asc(checkIns.createdAt)),
    ]);
    const [previous] = current
      ? []
      : await ctx.db.select({ id: plans.id }).from(plans).where(and(eq(plans.patientId, link.patientId), eq(plans.status, "archived"))).limit(1);
    return {
      state: "ok",
      patientName: patient!.name,
      nutritionistName: link.nutritionistName,
      nutritionistPhone: patient!.nutritionistPhone,
      hideNumbers: patient!.hideNumbers ?? !patient!.showNumbersByDefault,
      plan: current ? toSharedPlan(current.plan, current.firstOpenedAt) : null,
      hadPlan: Boolean(previous),
      checkInsToday: todayRows.map(toDomainCheckIn),
    };
  }),

  /** Primeira abertura do plano vigente (o "não lido" some para o nutricionista). Repetir não muda nada. */
  markPlanRead: patientProcedure.input(z.object({ planId: z.uuid() })).mutation(async ({ ctx, input }) => {
    await assertCurrentPlan(ctx.db, ctx.patientId, input.planId);
    await ctx.db.insert(planReads).values({ planId: input.planId, patientId: ctx.patientId }).onConflictDoNothing();
    return { ok: true as const };
  }),

  checkIn: createTRPCRouter({
    /**
     * Registro de uma refeição do plano vigente: hoje ou, sem `date`, até `RETRO_DAYS` dias atrás
     * (antes da publicação, só das refeições que já estavam no plano daquele dia). Um por dia e refeição:
     * registrar de novo troca o status.
     */
    upsert: patientProcedure
      .input(
        z.object({
          planId: z.uuid(),
          mealId: z.string().min(1).max(64),
          status: z.enum(["segui", "parcial", "nao"]),
          date: z.iso.date().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const plan = await assertCurrentPlan(ctx.db, ctx.patientId, input.planId);
        const meal = plan.content.meals.find((m) => m.id === input.mealId);
        if (!meal) throw new TRPCError({ code: "BAD_REQUEST", message: "Esta refeição não está no seu plano. Recarregue a página." });

        const now = new Date();
        const today = todayIn(APP_TIME_ZONE, now);
        const date = input.date ?? today;
        const planned = mealsForDate(plan.content, date).some((m) => m.id === meal.id);
        const inRange = date <= today && date >= addDays(today, -RETRO_DAYS);
        const isOpen = async () => date === today || pastMealIds(await recentVersions(ctx.db, ctx.patientId, now), date, APP_TIME_ZONE).includes(meal.id);
        if (!inRange || (planned && !(await isOpen()))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Este dia não aceita mais registro." });
        }
        if (!planned) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Esta refeição não é deste dia. Recarregue a página." });
        }

        const status = toDbCheckInStatus(input.status);
        const [row] = await ctx.db
          .insert(checkIns)
          .values({ patientId: ctx.patientId, planId: plan.id, mealId: meal.id, mealName: meal.name, date, status })
          .onConflictDoUpdate({
            target: [checkIns.patientId, checkIns.date, checkIns.mealId],
            set: { status, planId: plan.id, mealName: meal.name, updatedAt: now },
          })
          .returning({ id: checkIns.id });
        return { id: row!.id };
      }),

    /** Comentário de um check-in do próprio vínculo. Não muda a hora do registro. */
    setNote: patientProcedure
      .input(z.object({ id: z.uuid(), note: z.string().trim().max(280) }))
      .mutation(async ({ ctx, input }) => {
        const [row] = await ctx.db
          .update(checkIns)
          .set({ note: input.note, updatedAt: sql`${checkIns.updatedAt}` })
          .where(and(eq(checkIns.id, input.id), eq(checkIns.patientId, ctx.patientId)))
          .returning({ id: checkIns.id });
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Registro não encontrado." });
        return { id: row.id };
      }),
  }),

  /** Adesão de 30 dias, calendário do mês, semana atual e os check-ins desses dias. */
  progress: patientProcedure.input(z.object({ month: monthSchema })).query(async ({ ctx, input }): Promise<PatientProgress> => {
    const now = new Date();
    const today = todayIn(APP_TIME_ZONE, now);
    const grid = calendarGrid(input.month);
    const week = weekOf(today);
    const since30 = addDays(today, -29);
    const inRange = (date: string, days: string[]) => date >= days[0]! && date <= days[days.length - 1]!;
    const from = [grid[0]!, week[0]!, since30].sort()[0]!;
    const to = [grid[grid.length - 1]!, week[6]!].sort()[1]!;

    const [heads, rows, [any], versions] = await Promise.all([
      loadPlanHeads(ctx.db, [ctx.patientId], true),
      ctx.db
        .select()
        .from(checkIns)
        .where(and(eq(checkIns.patientId, ctx.patientId), gte(checkIns.date, from), lte(checkIns.date, to)))
        .orderBy(asc(checkIns.date), asc(checkIns.createdAt)),
      ctx.db.select({ id: checkIns.id }).from(checkIns).where(eq(checkIns.patientId, ctx.patientId)).limit(1),
      recentVersions(ctx.db, ctx.patientId, now),
    ]);
    const plansOfPatient = heads.get(ctx.patientId) ?? [];
    const list = rows.map(toDomainCheckIn);
    const firstAt = firstPublishedAt(plansOfPatient);
    const { hasDietOn } = dietScheduleOf(plansOfPatient);
    const day = (date: string) => ({
      date,
      status: dayStatus({ date, checkIns: list.filter((c) => c.date === date), firstPublishedAt: firstAt, hasDiet: hasDietOn(date), now, tz: APP_TIME_ZONE }),
    });
    return {
      adherence30: adherenceOf(plansOfPatient, list, 30, now),
      days: grid.map(day),
      week: week.map(day),
      checkIns: list.filter((c) => inRange(c.date, grid) || inRange(c.date, week)),
      hasCheckIns: Boolean(any),
      openDays: Array.from({ length: RETRO_DAYS }, (_, i) => addDays(today, -(i + 1))).map((date) => ({ date, mealIds: pastMealIds(versions, date, APP_TIME_ZONE) })),
    };
  }),

  /** Dados da conta, nutricionista e termos aceitos. Sem vínculo liberado: o aceite do cadastro. */
  profile: authedProcedure.query(async ({ ctx }): Promise<PatientProfile> => {
    const link = ctx.viewer.patientLinks.find(canEnterPatientArea);
    const account = { email: ctx.user.email, hasPassword: ctx.user.hasPassword };
    const accepted = (patientId: string | null) =>
      ctx.db
        .select()
        .from(consents)
        .where(
          and(
            eq(consents.userId, ctx.user.id),
            patientId ? eq(consents.patientId, patientId) : isNull(consents.patientId),
            isNull(consents.revokedAt),
          ),
        )
        .orderBy(asc(consents.acceptedAt));

    if (!link) {
      const rows = await accepted(null);
      return { ...account, patientId: null, name: ctx.viewer.profile?.fullName ?? "", consents: rows.map(toDomainConsent), nutritionist: null };
    }
    const [[row], rows] = await Promise.all([
      ctx.db
        .select({ name: patients.name, profile: profiles, nutritionist: nutritionists, nutritionistEmail: authUsers.email })
        .from(patients)
        .innerJoin(nutritionists, eq(nutritionists.userId, patients.nutritionistId))
        .innerJoin(profiles, eq(profiles.id, nutritionists.userId))
        .innerJoin(authUsers, eq(authUsers.id, nutritionists.userId))
        .where(eq(patients.id, link.patientId))
        .limit(1),
      accepted(link.patientId),
    ]);
    return {
      ...account,
      patientId: link.patientId,
      name: row!.name,
      consents: rows.map(toDomainConsent),
      nutritionist: toDomainNutritionist(row!.profile, row!.nutritionist, row!.nutritionistEmail ?? ""),
    };
  }),
});
