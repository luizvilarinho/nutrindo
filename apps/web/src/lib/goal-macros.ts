// Macros da meta em % das kcal: cada edição redistribui os outros para a soma fechar 100%.
// Sem imports de runtime: dá para conferir as regras com um script fora do Next.
import type { GoalValues } from "@/lib/mock/types";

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
