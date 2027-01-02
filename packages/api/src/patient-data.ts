import {
  accessStatus,
  addDays,
  adherence,
  APP_TIME_ZONE,
  dayForDate,
  daysOnAir,
  firstPublishedAt,
  mealsForDate,
  planSummary,
  recentNote,
  timeIn,
  todayIn,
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

/**
 * Plano sem o documento. `meals` e `days` (adesão, calendário e "Por refeição"): no vigente e nas versões que
 * saíram do ar há pouco (`RECENT_VERSION_DAYS`); nas outras, `meals` é nulo.
 */
export type PlanHead = PlanHeader & { meals: MealHead[] | null; days?: DietDay[] };

function group<T>(ids: string[], rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>(ids.map((id) => [id, []]));
  for (const row of rows) map.get(key(row))?.push(row);
  return map;
}

/** Cobre a adesão de 30 dias, com folga, sem abrir o documento do histórico inteiro de cada paciente. */
const RECENT_VERSION_DAYS = 35;

/**
 * Planos dos pacientes, com a primeira leitura e as refeições (id, nome, horário, dieta) das versões recentes.
 * `allVersions`: de todas as versões, para o calendário de meses antigos de um paciente.
 */
export async function loadPlanHeads(db: DbExecutor, patientIds: string[], allVersions = false): Promise<Map<string, PlanHead[]>> {
  if (patientIds.length === 0) return new Map();
  const withMeals = allVersions
    ? sql`${plans.status} <> 'draft'`
    : sql`(${plans.status} = 'published' or ${plans.archivedAt} > now() - make_interval(days => ${RECENT_VERSION_DAYS}))`;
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
      meals: sql<MealHead[] | null>`case when ${withMeals} then (
        select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.value->>'id', 'name', m.value->>'name', 'time', m.value->>'time', 'dayId', m.value->>'dayId')) order by m.idx), '[]'::jsonb)
        from jsonb_array_elements(${plans.content}->'meals') with ordinality as m(value, idx)
      ) end`,
      days: sql<DietDay[] | null>`case when ${withMeals} then ${plans.content}->'days' end`,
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
 * Dieta de cada data, pela versão que estava no ar naquele dia (a última, se mudou no dia): editar o plano não
 * muda o que era previsto antes. Dia sem plano no ar, depois do primeiro, conta como "sem dieta".
 */
export function dietScheduleOf(plans: PlanHead[]): { mealTimesOf: (date: string) => string[]; hasDietOn: (date: string) => boolean } {
  const versions = plans
    .flatMap((p) => (p.publishedAt ? [{ ...p, publishedAt: p.publishedAt, ...daysOnAir({ ...p, publishedAt: p.publishedAt }, APP_TIME_ZONE) }] : []))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const first = versions.at(-1)?.from;
  const versionOn = (date: string) => versions.find((v) => v.from <= date && (v.to === null || date <= v.to));
  return {
    mealTimesOf: (date) => {
      const v = versionOn(date);
      if (!v?.meals) return [];
      const times = mealsForDate({ meals: v.meals, days: v.days }, date).map((m) => m.time);
      // Saiu do ar neste dia e nada entrou no lugar: só conta o que vinha antes da hora em que saiu.
      const until = v.to === date && v.archivedAt ? timeIn(new Date(v.archivedAt), APP_TIME_ZONE) : null;
      return until ? times.filter((t) => t <= until) : times;
    },
    hasDietOn: (date) => {
      if (!first || date < first) return true;
      const v = versionOn(date);
      return v !== undefined && (v.meals === null || dayForDate({ days: v.days }, date) !== null);
    },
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
  const { hasDietOn } = dietScheduleOf(input.plans);
  const today = todayIn(APP_TIME_ZONE, input.now);
  // A grade do Resumo mostra a semana atual e a anterior.
  const shown = Array.from({ length: 14 }, (_, i) => addDays(today, -i));
  return {
    plans: planSummary(headers),
    currentMeals: current?.meals ?? [],
    currentDays: current?.days,
    datesOff: shown.filter((date) => !hasDietOn(date)),
    lastCheckIn: input.lastCheckIn,
    adherence7: adherenceOf(input.plans, input.recent, 7, input.now),
    recentNote: recentNote(input.recent, 7, input.now, APP_TIME_ZONE),
    access: accessStatus(input.patient),
  };
}
