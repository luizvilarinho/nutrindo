// Check-ins do seed de desenvolvimento (adaptado de apps/web/src/lib/mock/seed/checkins.ts).
import { mealsForDate, type CheckIn, type CheckInStatus, type Plan } from "@nutrindo/core";
import type { PlanScenario } from "./plans";
import { pick, type SeedClock, type SeedIds } from "./random";

const NOTES_PARTIAL = [
  "Comi metade, estava sem fome.",
  "Troquei o arroz por macarrão.",
  "Almocei fora e escolhi algo parecido.",
  "Comi uma fruta no lugar.",
];
const NOTES_MISSED = ["Reunião até tarde, acabei pulando.", "Esqueci de levar o lanche.", "Dia corrido, não deu."];

/** Janela de check-ins do seed, em dias de São Paulo. */
export const CHECKIN_DAYS = 30;

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Check-ins por refeição do plano que estava vigente em cada dia dos últimos 30 dias. */
export function buildCheckIns(
  patientId: string,
  plans: Plan[],
  scenario: PlanScenario,
  ctx: { clock: SeedClock; rand: () => number; ids: SeedIds },
): CheckIn[] {
  const { clock, rand, ids } = ctx;
  const rate = scenario.checkinRate ?? 0;
  if (rate <= 0) return [];
  const adherence = scenario.adherence ?? 0.7;
  const published = plans.filter((p) => p.publishedAt);
  const nowIso = clock.now.toISOString();
  const out: CheckIn[] = [];

  for (let d = CHECKIN_DAYS; d >= 0; d--) {
    if (scenario.lastCheckInDaysAgo !== undefined && d < scenario.lastCheckInDaysAgo) break;
    const dayStart = clock.at(d, "00:00");
    const dayEnd = clock.at(d, "23:59");
    const plan = published.find((p) => (p.publishedAt as string) <= dayEnd && (!p.archivedAt || p.archivedAt > dayStart));
    if (!plan) continue;
    for (const meal of mealsForDate(plan, clock.date(d))) {
      const [h = 0, m = 0] = meal.time.split(":").map(Number);
      const minutes = Math.min(23 * 60 + 59, h * 60 + m + Math.floor(rand() * 50));
      const at = clock.at(d, hhmm(minutes));
      if (at > nowIso || at < (plan.publishedAt as string)) continue;
      if (rand() > rate) continue;
      const r = rand();
      const status: CheckInStatus = r < adherence ? "segui" : r < adherence + (1 - adherence) * 0.6 ? "parcial" : "nao";
      const note = status === "segui" || rand() < 0.6 ? "" : pick(rand, status === "parcial" ? NOTES_PARTIAL : NOTES_MISSED);
      out.push({ id: ids.uuid(), patientId, planId: plan.id, mealId: meal.id, mealName: meal.name, date: clock.date(d), status, note, at });
    }
  }
  return out;
}

/** Check-ins de hoje da Marina como no estudo de layout (café parcial, almoço seguido); em dia sem dieta, nenhum. */
export function applyMarinaToday(checkIns: CheckIn[], plan: Plan, ctx: { clock: SeedClock; ids: SeedIds }): CheckIn[] {
  const { clock, ids } = ctx;
  const today = clock.date(0);
  const rest = checkIns.filter((c) => !(c.patientId === plan.patientId && c.date === today));
  const nowIso = clock.now.toISOString();
  const fixed: CheckIn[] = [];
  const [cafe, almoco] = mealsForDate(plan, today);
  const cafeAt = clock.at(0, "07:40");
  if (cafe && cafeAt <= nowIso)
    fixed.push({ id: ids.uuid(), patientId: plan.patientId, planId: plan.id, mealId: cafe.id, mealName: cafe.name, date: today, status: "parcial", note: "Troquei o pão por tapioca.", at: cafeAt });
  const almocoAt = clock.at(0, "12:48");
  if (almoco && almocoAt <= nowIso)
    fixed.push({ id: ids.uuid(), patientId: plan.patientId, planId: plan.id, mealId: almoco.id, mealName: almoco.name, date: today, status: "segui", note: "", at: almocoAt });
  return [...rest, ...fixed];
}
