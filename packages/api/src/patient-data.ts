import {
  accessStatus,
  adherence,
  APP_TIME_ZONE,
  dayForDate,
  firstPublishedAt,
  mealsForDate,
  planSummary,
  recentNote,
  type Adherence,
  type CheckIn,
  type DietDay,
  type Invite,
  type Meal,
  type PatientOverview,
  type PlanHeader,
} from "@nutrindo/core";
import { schema, type InviteRow } from "@nutrindo/db";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { DbExecutor } from "./db";
import { toDomainCheckIn } from "./mappers/check-in";
import { toDomainPlanHeader } from "./mappers/plan";

// Leituras em lote dos dados de acompanhamento de vários pacientes (lista, página do paciente e
// followUp). Uma consulta por tipo de dado, nunca uma por paciente.

const { checkIns, invites, patients, planReads, plans } = schema;

type MealHead = Pick<Meal, "id" | "name" | "time" | "dayId">;

/** Plano sem o documento; `meals` e `days` só no vigente (para adesão e "Por refeição"). */
export type PlanHead = PlanHeader & { meals: MealHead[] | null; days?: DietDay[] };

function group<T>(ids: string[], rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>(ids.map((id) => [id, []]));
  for (const row of rows) map.get(key(row))?.push(row);
  return map;
}

/** Planos dos pacientes, com a primeira leitura e as refeições (id, nome, horário, dieta) do vigente. */
export async function loadPlanHeads(db: DbExecutor, patientIds: string[]): Promise<Map<string, PlanHead[]>> {
  if (patientIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: plans.id,
      patientId: plans.patientId,
      title: plans.title,
      status: plans.status,
      goal: plans.goal,
      basedOn: plans.basedOn,
      publishedAt: plans.publishedAt,
      archivedAt: plans.archivedAt,
      endsOn: plans.endsOn,
      createdAt: plans.createdAt,
      updatedAt: plans.updatedAt,
      firstOpenedAt: planReads.firstOpenedAt,
      meals: sql<MealHead[] | null>`case when ${plans.status} = 'published' then (
        select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.value->>'id', 'name', m.value->>'name', 'time', m.value->>'time', 'dayId', m.value->>'dayId')) order by m.idx), '[]'::jsonb)
        from jsonb_array_elements(${plans.content}->'meals') with ordinality as m(value, idx)
      ) end`,
      days: sql<DietDay[] | null>`case when ${plans.status} = 'published' then ${plans.content}->'days' end`,
    })
    .from(plans)
    .leftJoin(planReads, and(eq(planReads.planId, plans.id), eq(planReads.patientId, plans.patientId)))
    .where(inArray(plans.patientId, patientIds));
  const heads = rows.map(({ firstOpenedAt, meals, days, ...row }) => ({ ...toDomainPlanHeader(row, firstOpenedAt), meals, days: days ?? undefined }));
  return group(patientIds, heads, (p) => p.patientId);
}

/** Convite mais recente de cada paciente (qualquer status). */
export async function loadLatestInvites(db: DbExecutor, patientIds: string[]): Promise<Map<string, InviteRow>> {
  if (patientIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([invites.patientId])
    .from(invites)
    .where(inArray(invites.patientId, patientIds))
    .orderBy(invites.patientId, desc(invites.createdAt));
  return new Map(rows.map((r) => [r.patientId, r]));
}

/** Último check-in de cada paciente: uma linha por paciente pelo índice (sem ler o histórico todo). */
export async function loadLastCheckIns(db: DbExecutor, patientIds: string[]): Promise<Map<string, CheckIn>> {
  if (patientIds.length === 0) return new Map();
  const last = db
    .select()
    .from(checkIns)
    .where(eq(checkIns.patientId, patients.id))
    .orderBy(desc(checkIns.updatedAt))
    .limit(1)
    .as("last_check_in");
  const rows = await db
    .select()
    .from(patients)
    .innerJoinLateral(last, sql`true`)
    .where(inArray(patients.id, patientIds));
  return new Map(rows.map(({ last_check_in: c }) => [c.patientId, toDomainCheckIn(c)]));
}

/** Check-ins dos pacientes a partir de uma data ("AAAA-MM-DD", inclusive). */
export async function loadCheckInsSince(db: DbExecutor, patientIds: string[], from: string): Promise<Map<string, CheckIn[]>> {
  if (patientIds.length === 0) return new Map();
  const rows = await db
    .select()
    .from(checkIns)
    .where(and(inArray(checkIns.patientId, patientIds), gte(checkIns.date, from)))
    .orderBy(desc(checkIns.updatedAt));
  return group(patientIds, rows.map(toDomainCheckIn), (c) => c.patientId);
}

/**
 * Dieta de cada data, pelo plano vigente (também nas datas anteriores à publicação dele).
 * Sem plano vigente: nenhuma refeição prevista, e nenhum dia é "sem dieta".
 */
export function dietScheduleOf(plans: PlanHead[]): { mealTimesOf: (date: string) => string[]; hasDietOn: (date: string) => boolean } {
  const current = plans.find((p) => p.status === "publicado");
  if (!current) return { mealTimesOf: () => [], hasDietOn: () => true };
  const content = { meals: current.meals ?? [], days: current.days };
  return {
    mealTimesOf: (date) => mealsForDate(content, date).map((m) => m.time),
    hasDietOn: (date) => dayForDate(content, date) !== null,
  };
}

/** Adesão de um paciente a partir dos planos dele e dos check-ins do período. */
export function adherenceOf(plans: PlanHead[], recent: CheckIn[], days: number, now: Date): Adherence {
  return adherence({
    checkIns: recent,
    firstPublishedAt: firstPublishedAt(plans),
    ...dietScheduleOf(plans),
    days,
    now,
    tz: APP_TIME_ZONE,
  });
}

/** Cabeçalho e resumo da página do paciente. `recent`: check-ins dos últimos 7 dias. */
export function buildOverview(input: {
  plans: PlanHead[];
  recent: CheckIn[];
  lastCheckIn: CheckIn | null;
  patient: { active: boolean; invite: Pick<Invite, "status"> | null };
  now: Date;
}): PatientOverview {
  const headers = input.plans.map(({ meals: _meals, days: _days, ...p }) => p);
  const current = input.plans.find((p) => p.status === "publicado");
  return {
    plans: planSummary(headers),
    currentMeals: current?.meals ?? [],
    currentDays: current?.days,
    lastCheckIn: input.lastCheckIn,
    adherence7: adherenceOf(input.plans, input.recent, 7, input.now),
    recentNote: recentNote(input.recent, 7, input.now, APP_TIME_ZONE),
    access: accessStatus(input.patient),
  };
}
