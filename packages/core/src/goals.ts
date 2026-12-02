// Metas: macros em % das kcal (cada edição redistribui os outros para a soma fechar 100%),
// conversões de unidade e dados para o cálculo por fórmula.
import { APP_TIME_ZONE, ageFromBirth, daysBetween, todayIn } from "./dates";
import type { Assessment, GoalValues, Sex } from "./domain";

export type MacroKey = "proteinG" | "carbsG" | "fatG";

export const MACRO_KEYS: MacroKey[] = ["proteinG", "carbsG", "fatG"];

/** kcal por grama (Atwater). */
export const ATWATER: Record<MacroKey, number> = { proteinG: 4, carbsG: 4, fatG: 9 };

/** Gordura aplicada ao editar proteína ou carboidrato com a gordura em 0. */
export const DEFAULT_FAT_PCT = 20;

/** Gramas inteiros e % com até 1 casa. */
export type MacroValue = { g: number; pct: number };
/** `null` = não definido (meta nova antes da primeira edição ou meta antiga sem o macro). */
export type Macros = Record<MacroKey, MacroValue | null>;
/** Macros e as kcal em que os gramas foram calculados. */
export type MacroDraft = { macros: Macros; kcal: number | null };

export const EMPTY_MACROS: Macros = { proteinG: null, carbsG: null, fatG: null };

// Limites da meta, iguais na aba Metas e na "Meta do plano" (pontos de partida da pesquisa, a validar com nutricionistas).
export const KCAL_MIN = 500;
export const KCAL_MAX = 6000;
export const PROTEIN_MIN_GKG = 0.8;
export const PROTEIN_MAX_GKG = 2.2;
export const FAT_MIN_PCT = 15;

/** Erro da meta de energia (`null` = vazia; NaN = texto inválido), ou null quando vale. */
export function goalKcalError(kcal: number | null): string | null {
  if (kcal === null) return "Informe a meta de energia.";
  if (Number.isNaN(kcal) || kcal < KCAL_MIN || kcal > KCAL_MAX) return "Use um valor entre 500 e 6.000 kcal.";
  return null;
}

/** Erro da fibra (opcional), ou null quando vale. */
export function goalFiberError(fiber: number | null): string | null {
  return fiber !== null && (Number.isNaN(fiber) || fiber < 0) ? "Use um número maior ou igual a zero." : null;
}

/** Valores gravados na meta: kcal inteiras e fibra com 1 casa. */
export function roundGoalKcal(kcal: number): number {
  return Math.round(kcal);
}

export function roundGoalFiber(fiber: number | null): number | null {
  return fiber == null ? null : Math.round(fiber * 10) / 10;
}

// As contas usam décimos de ponto percentual inteiros (1000 = 100%) para não acumular erro de ponto flutuante.
function tenths(pct: number): number {
  return Math.round(pct * 10);
}

export function pctFromGrams(g: number, key: MacroKey, kcal: number): number {
  return tenths((g * ATWATER[key] * 100) / kcal) / 10;
}

export function gramsFromPct(pct: number, key: MacroKey, kcal: number): number {
  return Math.round((pct * kcal) / 100 / ATWATER[key]);
}

/** Macros de uma meta salva, como estão (metas antigas podem não somar 100%). */
export function macrosFromGoal(goal: Pick<GoalValues, "kcal" | "proteinG" | "carbsG" | "fatG" | "macroPct"> | null): MacroDraft {
  if (!goal) return { macros: EMPTY_MACROS, kcal: null };
  const macros = { ...EMPTY_MACROS };
  for (const k of MACRO_KEYS) {
    const g = goal[k];
    if (g != null) macros[k] = { g, pct: goal.macroPct?.[k] ?? pctFromGrams(g, k, goal.kcal) };
  }
  return { macros, kcal: goal.kcal };
}

/** Macros nas kcal pedidas: as % se mantêm e os gramas são recalculados. */
export function macrosForKcal(draft: MacroDraft, kcal: number): Macros {
  if (draft.kcal === kcal) return draft.macros;
  const out = { ...EMPTY_MACROS };
  for (const k of MACRO_KEYS) {
    const v = draft.macros[k];
    out[k] = v ? { g: gramsFromPct(v.pct, k, kcal), pct: v.pct } : null;
  }
  return out;
}

// Sugestão para meta nova (decisão de UX de 01/12): proteína 1,6 g/kg (20% das kcal sem peso) e gordura 30%; o carboidrato completa.
export const SUGGESTED_PROTEIN_GKG = 1.6;
export const SUGGESTED_PROTEIN_PCT = 20;
export const SUGGESTED_FAT_PCT = 30;

/** Macros sugeridos nas kcal pedidas. A proteína vai até o que sobra depois da gordura (o carboidrato nunca fica negativo). */
export function suggestedMacros(kcal: number, weightKg: number | null): Record<MacroKey, MacroValue> {
  const fat = SUGGESTED_FAT_PCT * 10;
  // Sem kcal (0 ou inválida) não dá para converter gramas em %: usa só as porcentagens sugeridas.
  const byWeight = weightKg != null && weightKg > 0 && kcal > 0 ? Math.round(SUGGESTED_PROTEIN_GKG * weightKg) : null;
  const wanted = byWeight != null ? tenths((byWeight * ATWATER.proteinG * 100) / kcal) : SUGGESTED_PROTEIN_PCT * 10;
  const protein = Math.min(wanted, 1000 - fat);
  const carbs = 1000 - fat - protein;
  return {
    proteinG: { g: byWeight != null && protein === wanted ? byWeight : gramsFromPct(protein / 10, "proteinG", kcal), pct: protein / 10 },
    carbsG: { g: gramsFromPct(carbs / 10, "carbsG", kcal), pct: carbs / 10 },
    fatG: { g: gramsFromPct(SUGGESTED_FAT_PCT, "fatG", kcal), pct: SUGGESTED_FAT_PCT },
  };
}

/** Soma das %, ou `null` sem nenhum macro definido. */
export function macroPctSum(macros: Macros): number | null {
  if (MACRO_KEYS.every((k) => macros[k] == null)) return null;
  return MACRO_KEYS.reduce((s, k) => s + tenths(macros[k]?.pct ?? 0), 0) / 10;
}

export type MacroEdit = {
  macros: Record<MacroKey, MacroValue>;
  /** O valor digitado passou do disponível e foi limitado ao máximo. */
  limited: boolean;
};

/**
 * Aplica a edição de um macro (em g ou %) e redistribui os outros:
 * - proteína: gordura em 0 passa a 20%, senão fica como está; o restante vai para o carboidrato;
 * - carboidrato: o mesmo, com o restante indo para a proteína;
 * - gordura: o restante é dividido igualmente entre proteína e carboidrato.
 * O macro calculado absorve o arredondamento, para a soma fechar 100%.
 * Valor negativo ou inválido conta como 0; valor acima do disponível é limitado ao máximo.
 */
export function editMacro(current: Macros, kcal: number, key: MacroKey, value: number, unit: "g" | "pct"): MacroEdit {
  const typed = Number.isFinite(value) && value > 0 ? value : 0;
  const grams = unit === "g" ? Math.round(typed) : null;
  const wanted = grams != null ? tenths((grams * ATWATER[key] * 100) / kcal) : tenths(typed);
  const cur = (k: MacroKey) => Math.min(1000, tenths(current[k]?.pct ?? 0));

  const pct: Record<MacroKey, number> = { proteinG: 0, carbsG: 0, fatG: 0 };
  let max: number;
  if (key === "fatG") {
    max = 1000;
    pct.fatG = Math.min(wanted, max);
    pct.proteinG = Math.floor((1000 - pct.fatG) / 2);
    pct.carbsG = 1000 - pct.fatG - pct.proteinG;
  } else {
    const other: MacroKey = key === "proteinG" ? "carbsG" : "proteinG";
    pct.fatG = cur("fatG") === 0 ? DEFAULT_FAT_PCT * 10 : cur("fatG");
    max = 1000 - pct.fatG;
    pct[key] = Math.min(wanted, max);
    pct[other] = max - pct[key];
  }
  const limited = wanted > max;

  const macros = {} as Record<MacroKey, MacroValue>;
  for (const k of MACRO_KEYS) {
    const p = pct[k] / 10;
    const kept = current[k];
    let g = gramsFromPct(p, k, kcal);
    if (k === key && grams != null && !limited) g = grams;
    // A gordura que não mudou mantém os gramas (podem ter sido digitados).
    else if (k === "fatG" && key !== "fatG" && kept && tenths(kept.pct) === pct.fatG) g = kept.g;
    macros[k] = { g, pct: p };
  }
  return { macros, limited };
}

// ---------- unidades e fórmula ----------

export type MacroUnit = GoalValues["macroInputMode"];

// Limites das validações e dos avisos (pontos de partida da pesquisa, a validar com nutricionistas).
export const FACTOR_MIN = 1;
export const FACTOR_MAX = 2.5;
export const ADJUSTMENT_MAX = 1500;
export const ADJUSTMENT_WARN_PCT = 25;
export const ASSESSMENT_MAX_DAYS = 90;
export const KCAL_PER_KG = 7700;

/** Valor na unidade pedida a partir dos gramas. */
export function fromGrams(grams: number | null, unit: MacroUnit, key: MacroKey, kcal: number | null, weightKg: number | null): number | null {
  if (grams == null || Number.isNaN(grams)) return null;
  if (unit === "g") return grams;
  if (unit === "gkg") return weightKg ? grams / weightKg : null;
  return kcal ? ((grams * ATWATER[key]) / kcal) * 100 : null;
}

export type FormulaInputs =
  | { ok: true; assessment: Assessment; weightKg: number; heightM: number; ageYears: number; sex: Sex; daysOld: number }
  | { ok: false; missing: string[] };

/** Dados para a fórmula: avaliação mais recente, sexo e idade do cadastro (datas em São Paulo). */
export function formulaInputs(input: { assessment: Assessment | null; sex: Sex | null; birthDate: string | null; now: Date }): FormulaInputs {
  const { assessment, sex, now } = input;
  const ageYears = ageFromBirth(input.birthDate, now, APP_TIME_ZONE);
  const missing: string[] = [];
  if (!assessment) missing.push("Registre peso e altura para calcular por fórmula.");
  if (!sex) missing.push("Falta o sexo no cadastro.");
  if (ageYears == null) missing.push("Falta a data de nascimento no cadastro.");
  if (!assessment || !sex || ageYears == null) return { ok: false, missing };
  return {
    ok: true,
    assessment,
    weightKg: assessment.weightKg,
    heightM: assessment.heightM,
    ageYears,
    sex,
    daysOld: daysBetween(assessment.date, todayIn(APP_TIME_ZONE, now)),
  };
}

/** Peso de referência para o g/kg de uma meta salva (`latestWeightKg`: peso da avaliação mais recente). */
export function goalWeight(goal: GoalValues, latestWeightKg: number | null): number | null {
  return goal.referenceWeightKg ?? goal.formula?.weightKg ?? latestWeightKg;
}
