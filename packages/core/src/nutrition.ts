/**
 * Cálculos nutricionais compartilhados entre web, mobile e API.
 *
 * Convenção: valores de alimento são sempre por 100 g (padrão da TACO).
 */

export type Macros = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

/** Fatores de Atwater (kcal por grama). */
export const KCAL_PER_GRAM = {
  protein: 4,
  carbs: 4,
  fat: 9,
} as const;

export const ZERO_MACROS: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** Estima kcal a partir dos macros, quando o alimento não traz energia medida. */
export function kcalFromMacros(m: Omit<Macros, "kcal">): number {
  return (
    m.proteinG * KCAL_PER_GRAM.protein +
    m.carbsG * KCAL_PER_GRAM.carbs +
    m.fatG * KCAL_PER_GRAM.fat
  );
}

/** Converte valores por 100 g para a quantidade consumida em gramas. */
export function scaleMacros(per100g: Macros, grams: number): Macros {
  if (!Number.isFinite(grams) || grams < 0) {
    throw new RangeError(`Quantidade inválida: ${grams}`);
  }
  const f = grams / 100;
  return {
    kcal: per100g.kcal * f,
    proteinG: per100g.proteinG * f,
    carbsG: per100g.carbsG * f,
    fatG: per100g.fatG * f,
  };
}

export function sumMacros(items: readonly Macros[]): Macros {
  return items.reduce<Macros>(
    (acc, m) => ({
      kcal: acc.kcal + m.kcal,
      proteinG: acc.proteinG + m.proteinG,
      carbsG: acc.carbsG + m.carbsG,
      fatG: acc.fatG + m.fatG,
    }),
    ZERO_MACROS,
  );
}

/** Arredonda para exibição: kcal inteiro, macros com 1 casa. */
export function roundMacros(m: Macros): Macros {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return {
    kcal: Math.round(m.kcal),
    proteinG: r1(m.proteinG),
    carbsG: r1(m.carbsG),
    fatG: r1(m.fatG),
  };
}
