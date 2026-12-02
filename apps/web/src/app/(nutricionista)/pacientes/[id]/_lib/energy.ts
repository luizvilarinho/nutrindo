// Metas: textos de apresentação (as regras e os cálculos ficam em @nutrindo/core).
import { ENERGY_FORMULA_LABELS, parseDecimal, type MacroUnit } from "@nutrindo/core";
import { fmtDateShort, fmtNumber } from "@/lib/format";
import type { GoalValues } from "@/lib/mock/types";

export const ACTIVITY_HINTS: Record<number, string> = {
  1.2: "pouco ou nenhum exercício",
  1.375: "exercício leve 1 a 3 dias/semana",
  1.55: "moderado 3 a 5 dias/semana",
  1.725: "intenso 6 a 7 dias/semana",
  1.9: "muito intenso ou trabalho físico diário",
};

const UNIT_DECIMALS: Record<MacroUnit, number> = { g: 0, gkg: 1, pct: 0 };

/** Texto para o campo (vírgula decimal, sem separador de milhar). */
export function toInputText(value: number | null, unit: MacroUnit): string {
  if (value == null || Number.isNaN(value)) return "";
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: UNIT_DECIMALS[unit], useGrouping: false }).format(value);
}

/** "122 g", "1,8 g/kg", "29%" ou "—". */
export function fmtMacro(value: number | null, unit: MacroUnit): string {
  if (value == null || Number.isNaN(value)) return "—";
  if (unit === "g") return `${fmtNumber(Math.round(value))} g`;
  if (unit === "gkg") return `${fmtNumber(value, 1)} g/kg`;
  return `${fmtNumber(Math.round(value))}%`;
}

/** Aceita "−400", "-400" e "+300". Vazio → null; inválido → NaN. */
export function parseSigned(text: string): number | null {
  return parseDecimal(text.replace(/[−–]/g, "-").replace(/^\+/, ""));
}

/** "+300", "−400", "0". */
export function fmtSigned(n: number, decimals = 0): string {
  const r = decimals ? Number(n.toFixed(decimals)) : Math.round(n);
  if (r === 0) return "0";
  return `${r > 0 ? "+" : "−"}${fmtNumber(Math.abs(r), decimals)}`;
}

/** Fator de atividade: "1,55", "1,375". */
export function fmtFactor(n: number): string {
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(n);
}

/** Linha de origem da meta. */
export function goalOriginText(goal: GoalValues): string {
  const f = goal.formula;
  if (goal.source !== "formula" || !f) return "Digitada manualmente";
  const parts = [
    ENERGY_FORMULA_LABELS[f.method],
    `fator ${fmtFactor(f.activityFactor)}`,
    `${fmtSigned(f.adjustmentKcal)} kcal`,
    `peso de ${fmtDateShort(f.assessmentDate)} (${fmtNumber(f.weightKg, 1)} kg)`,
  ];
  const suggested = Math.round(f.suggestedKcal);
  if (Math.round(goal.kcal) !== suggested) {
    parts.push(`sugestão de ${fmtNumber(suggested)} kcal ajustada para ${fmtNumber(Math.round(goal.kcal))} kcal`);
  }
  return parts.join(" · ");
}
