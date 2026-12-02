// Conferência antes de publicar: os bloqueios e avisos de `validateForPublish` mais os avisos da meta.
import { fmtNumber } from "@/lib/format";
import { getPlan, resolvePlan, validateForPublish } from "@/lib/mock/selectors";
import type { MockDb } from "@/lib/mock/types";
import { compareToGoal } from "@/lib/nutrition";
import { signed } from "./plan-view";

/** Avisos da meta (não bloqueiam): plano sem meta ou energia fora da faixa. */
export function publishChecks(db: MockDb, planId: string): { errors: string[]; warnings: string[] } {
  const result = validateForPublish(db, planId);
  const plan = getPlan(db, planId);
  if (!plan || plan.meals.length === 0) return result;
  const warnings = [...result.warnings];
  if (!plan.goal) {
    warnings.push("Este plano não tem meta.");
  } else {
    const cmp = compareToGoal(resolvePlan(db, plan).totals.totals.kcal, plan.goal.kcal);
    if (cmp.status !== "na-faixa") {
      warnings.push(`Energia ${fmtNumber(Math.round(Math.abs(cmp.pct)))}% ${cmp.status} da meta (${signed(cmp.diff, "kcal")}).`);
    }
  }
  return { errors: result.errors, warnings };
}
