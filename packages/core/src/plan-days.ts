// Dietas do plano por dia da semana. Um plano sem `days` tem uma dieta só, que vale todos os dias.
// Só leitura: a edição fica em `plan-edit.ts`.
import { addDays, daysBetween, toISODateIn, weekdayIndex } from "./dates";
import type { DietDay, Meal, Plan } from "./domain";

/** Máximo de dietas num plano: uma por dia da semana. */
export const MAX_DAYS = 7;

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export const WEEKDAY_NAMES: readonly string[] = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
const WEEKDAY_SHORT = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

type WithDays<M extends { dayId?: string } = Meal> = { meals: M[]; days?: DietDay[] };

/** `id: null` = plano de dieta única. */
export type PlanDay = { id: string | null; name: string; weekdays: number[] };

type PlanDocument = Pick<Plan, "meals" | "generalNotes" | "supplements" | "days">;

/** O documento do plano (refeições, orientações e dietas). Use sempre esta função: remontar à mão perde as dietas. */
export function contentOf(p: PlanDocument): PlanDocument {
  return {
    ...(p.days ? { days: p.days } : {}),
    meals: p.meals,
    generalNotes: p.generalNotes,
    ...(p.supplements?.trim() ? { supplements: p.supplements } : {}),
  };
}

/** Troca o documento inteiro do plano: o que é opcional e não veio (dietas, suplementação) sai. */
export function withContent<P extends PlanDocument>(plan: P, content: PlanDocument): P {
  return { ...plan, days: undefined, supplements: undefined, ...contentOf(content) };
}

/** Dietas para exibir: a que ficou sem nome (rascunho em edição) aparece como "Dieta N". */
export function planDays(content: { days?: DietDay[] }): PlanDay[] {
  return content.days?.map((d, i) => ({ ...d, name: d.name.trim() || `Dieta ${i + 1}` })) ?? [{ id: null, name: "", weekdays: ALL_WEEKDAYS }];
}

export function mealsOfDay<M extends { dayId?: string }>(content: WithDays<M>, dayId: string | null): M[] {
  return content.days ? content.meals.filter((m) => m.dayId === dayId) : content.meals;
}

/** Dieta de uma data "AAAA-MM-DD", ou null quando o dia da semana não tem dieta. */
export function dayForDate(content: { days?: DietDay[] }, date: string): PlanDay | null {
  const weekday = weekdayIndex(date);
  return planDays(content).find((d) => d.weekdays.includes(weekday)) ?? null;
}

export function mealsForDate<M extends { dayId?: string }>(content: WithDays<M>, date: string): M[] {
  const day = dayForDate(content, date);
  return day ? mealsOfDay(content, day.id) : [];
}

/** Dias anteriores que ainda aceitam registro (ontem e mais dois). */
export const RETRO_DAYS = 3;

/** Dias de início e de fim (inclusive) em que a versão esteve no ar; `to: null` = ainda está. */
export function daysOnAir(v: { publishedAt: string; archivedAt: string | null }, tz: string): { from: string; to: string | null } {
  return { from: toISODateIn(new Date(v.publishedAt), tz), to: v.archivedAt && toISODateIn(new Date(v.archivedAt), tz) };
}

type PlanVersion = Pick<Plan, "status" | "publishedAt" | "archivedAt" | "meals" | "days">;

/**
 * Refeições do plano vigente que aceitam registro num dia passado: todas, desde a publicação dele; antes
 * disso, só as que já estavam na versão que o paciente tinha naquele dia (o plano foi editado depois).
 */
export function pastMealIds(versions: PlanVersion[], date: string, tz: string): string[] {
  const current = versions.find((v) => v.status === "publicado");
  if (!current?.publishedAt) return [];
  const ids = mealsForDate(current, date).map((m) => m.id);
  if (date >= daysOnAir({ ...current, publishedAt: current.publishedAt }, tz).from) return ids;
  const then = new Set(
    versions.flatMap((v) => {
      if (v === current || !v.publishedAt) return [];
      const { from, to } = daysOnAir({ ...v, publishedAt: v.publishedAt }, tz);
      return from <= date && to !== null && date <= to ? mealsForDate(v, date).map((m) => m.id) : [];
    }),
  );
  return ids.filter((id) => then.has(id));
}

/** Próxima data depois de `date` com dieta (até 7 dias), ou null. */
export function nextDietDate(content: { days?: DietDay[] }, date: string): string | null {
  for (let i = 1; i <= 7; i++) {
    const next = addDays(date, i);
    if (dayForDate(content, next)) return next;
  }
  return null;
}

export function uncoveredWeekdays(content: { days?: DietDay[] }): number[] {
  const covered = new Set(planDays(content).flatMap((d) => d.weekdays));
  return ALL_WEEKDAYS.filter((w) => !covered.has(w));
}

/** "seg, ter e qui" (curto) ou "segunda, terça e quinta" (longo); os sete: "todos os dias". */
export function weekdaysText(weekdays: number[], style: "curto" | "longo"): string {
  if (weekdays.length === 7) return "todos os dias";
  const names = [...weekdays].sort((a, b) => a - b).map((w) => (style === "curto" ? WEEKDAY_SHORT : WEEKDAY_NAMES)[w]!);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

/** Cada dia da semana em no máximo uma dieta e toda refeição numa dieta que existe. */
export function hasCoherentDays(content: WithDays<{ dayId?: string }>): boolean {
  const { days, meals } = content;
  if (!days) return meals.every((m) => m.dayId === undefined);
  const ids = new Set(days.map((d) => d.id));
  const weekdays = days.flatMap((d) => d.weekdays);
  return (
    days.length >= 2 &&
    days.length <= MAX_DAYS &&
    ids.size === days.length &&
    weekdays.every((w) => ALL_WEEKDAYS.includes(w)) &&
    new Set(weekdays).size === weekdays.length &&
    meals.every((m) => m.dayId !== undefined && ids.has(m.dayId))
  );
}

// ---------- fim do plano ----------

/** Dias antes do fim em que o paciente começa a ver o aviso. */
export const PLAN_END_NOTICE_DAYS = 7;

/** Até quando o fim do plano pode ser marcado. */
export const MAX_PLAN_END_DAYS = 365;

/** Data de fim aceita ao gravar: de hoje até um ano. */
export function isValidPlanEnd(endsOn: string, today: string): boolean {
  return endsOn >= today && endsOn <= addDays(today, MAX_PLAN_END_DAYS);
}

export type PlanEnd = { state: "soon" | "today" | "ended"; daysLeft: number };

/** Situação do fim do plano; null sem data ou quando ainda falta mais de uma semana. */
export function planEnd(endsOn: string | null, today: string): PlanEnd | null {
  if (!endsOn) return null;
  const daysLeft = daysBetween(today, endsOn);
  if (daysLeft > PLAN_END_NOTICE_DAYS) return null;
  return { state: daysLeft > 0 ? "soon" : daysLeft === 0 ? "today" : "ended", daysLeft };
}
