// Metas: conversões de macros, dados da fórmula e textos de origem.
// As fórmulas de TMB e o GET ficam em `lib/nutrition.ts` (bmrKcal, energyPlan).
import { ageFromBirth, daysSince, fmtDateShort, fmtNumber } from "@/lib/format";
import { latestAssessment } from "@/lib/mock/selectors";
import type { Assessment, GoalValues, Patient, Sex } from "@/lib/mock/types";
import { ATWATER, type MacroKey } from "@/lib/goal-macros";
import { ENERGY_FORMULA_LABELS } from "@/lib/nutrition";
import { parseDecimal } from "@/lib/validation";

export { ATWATER, FAT_MIN_PCT, KCAL_MAX, KCAL_MIN, MACRO_KEYS, PROTEIN_MAX_GKG, PROTEIN_MIN_GKG, type MacroKey } from "@/lib/goal-macros";
export type MacroUnit = GoalValues["macroInputMode"];

// Limites das validações e dos avisos (pontos de partida da pesquisa, a validar com nutricionistas).
export const FACTOR_MIN = 1;
export const FACTOR_MAX = 2.5;
export const ADJUSTMENT_MAX = 1500;
export const ADJUSTMENT_WARN_PCT = 25;
export const ASSESSMENT_MAX_DAYS = 90;
export const KCAL_PER_KG = 7700;

export const ACTIVITY_HINTS: Record<number, string> = {
  1.2: "pouco ou nenhum exercício",
  1.375: "exercício leve 1 a 3 dias/semana",
  1.55: "moderado 3 a 5 dias/semana",
  1.725: "intenso 6 a 7 dias/semana",
  1.9: "muito intenso ou trabalho físico diário",
};

/** Valor na unidade pedida a partir dos gramas. */
export function fromGrams(grams: number | null, unit: MacroUnit, key: MacroKey, kcal: number | null, weightKg: number | null): number | null {
  if (grams == null || Number.isNaN(grams)) return null;
  if (unit === "g") return grams;
  if (unit === "gkg") return weightKg ? grams / weightKg : null;
  return kcal ? ((grams * ATWATER[key]) / kcal) * 100 : null;
}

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

export type FormulaInputs =
  | { ok: true; assessment: Assessment; weightKg: number; heightM: number; ageYears: number; sex: Sex; daysOld: number }
  | { ok: false; missing: string[] };

/** Dados para a fórmula: avaliação mais recente, sexo e idade do cadastro. */
export function formulaInputs(patient: Patient): FormulaInputs {
  const assessment = latestAssessment(patient);
  const ageYears = ageFromBirth(patient.birthDate);
  const missing: string[] = [];
  if (!assessment) missing.push("Registre peso e altura para calcular por fórmula.");
  if (!patient.sex) missing.push("Falta o sexo no cadastro.");
  if (ageYears == null) missing.push("Falta a data de nascimento no cadastro.");
  if (!assessment || !patient.sex || ageYears == null) return { ok: false, missing };
  return {
    ok: true,
    assessment,
    weightKg: assessment.weightKg,
    heightM: assessment.heightM,
    ageYears,
    sex: patient.sex,
    daysOld: daysSince(assessment.date),
  };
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

/** Peso de referência para o g/kg de uma meta salva. */
export function goalWeight(goal: GoalValues, patient: Patient): number | null {
  return goal.referenceWeightKg ?? goal.formula?.weightKg ?? latestAssessment(patient)?.weightKg ?? null;
}
