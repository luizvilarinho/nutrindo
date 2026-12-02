import type { CheckIn, CheckInStatus, Plan } from "../types";
import { pick, sid, type SeedClock } from "./random";
import type { PlanScenario } from "./plans";

const NOTES_PARTIAL = [
  "Comi metade, estava sem fome.",
  "Troquei o arroz por macarrão.",
  "Almocei fora e escolhi algo parecido.",
  "Comi uma fruta no lugar.",
];
const NOTES_MISSED = ["Reunião até tarde, acabei pulando.", "Esqueci de levar o lanche.", "Dia corrido, não deu."];

const DAYS = 35;

/** Check-ins por refeição do plano que estava vigente em cada dia dos últimos 35 dias. */
export function buildCheckIns(patientId: string, plans: Plan[], scenario: PlanScenario, clock: SeedClock, rand: () => number): CheckIn[] {
  const rate = scenario.checkinRate ?? 0;
  if (rate <= 0) return [];
  const adherence = scenario.adherence ?? 0.7;
  const published = plans.filter((p) => p.publishedAt);
  const nowIso = clock.now.toISOString();
  const out: CheckIn[] = [];

  for (let d = DAYS; d >= 0; d--) {
    if (scenario.lastCheckInDaysAgo !== undefined && d < scenario.lastCheckInDaysAgo) break;
    const dayStart = clock.at(d, "00:00");
    const dayEnd = clock.at(d, "23:59");
    const plan = published.find((p) => (p.publishedAt as string) <= dayEnd && (!p.archivedAt || p.archivedAt > dayStart));
    if (!plan) continue;
    for (const meal of plan.meals) {
      const minutes = Math.floor(rand() * 50);
      const [h, m] = meal.time.split(":").map(Number);
      const time = `${String(h).padStart(2, "0")}:${String(Math.min(59, m + minutes)).padStart(2, "0")}`;
      const at = clock.at(d, time);
      if (at > nowIso || at < (plan.publishedAt as string)) continue;
      if (rand() > rate) continue;
      const r = rand();
      const status: CheckInStatus = r < adherence ? "segui" : r < adherence + (1 - adherence) * 0.6 ? "parcial" : "nao";
      const note = status === "segui" || rand() < 0.6 ? "" : pick(rand, status === "parcial" ? NOTES_PARTIAL : NOTES_MISSED);
      out.push({ id: sid("ck"), patientId, planId: plan.id, mealId: meal.id, mealName: meal.name, date: clock.date(d), status, note, at });
    }
  }
  return out;
}

/** Ajusta os check-ins de hoje da Marina para bater com o estudo de layout. */
export function applyMarinaToday(checkIns: CheckIn[], plan: Plan, clock: SeedClock): CheckIn[] {
  const today = clock.date(0);
  const rest = checkIns.filter((c) => !(c.patientId === plan.patientId && c.date === today));
  const nowIso = clock.now.toISOString();
  const fixed: CheckIn[] = [];
  const [cafe, almoco] = plan.meals;
  const cafeAt = clock.at(0, "07:40");
  if (cafe && cafeAt <= nowIso)
    fixed.push({ id: sid("ck"), patientId: plan.patientId, planId: plan.id, mealId: cafe.id, mealName: cafe.name, date: today, status: "parcial", note: "Troquei o pão por tapioca.", at: cafeAt });
  const almocoAt = clock.at(0, "12:48");
  if (almoco && almocoAt <= nowIso)
    fixed.push({ id: sid("ck"), patientId: plan.patientId, planId: plan.id, mealId: almoco.id, mealName: almoco.name, date: today, status: "segui", note: "", at: almocoAt });
  return [...rest, ...fixed];
}
