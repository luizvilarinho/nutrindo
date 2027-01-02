// Dinheiro em centavos inteiros. O texto digitado só vira número aqui.
import { parseDecimal } from "./schemas";

/** Maior valor aceito em qualquer lançamento: R$ 100.000,00. */
export const MAX_CENTS = 10_000_000;

/** Mais de 2 dígitos ou um ponto depois da vírgula: "1,500" e "1,500.00" podem ser mil e quinhentos, não R$ 1,50. */
const AMBIGUOUS_COMMA = /,(\d{3}|.*\.)/;

/** "300", "1.500,50" ou "R$ 19,99" → centavos. Vazio → null; negativo, texto, ambíguo ou mais de 2 casas → NaN. */
export function parseCents(text: string): number | null {
  const typed = text.replace(/\s/g, "").replace(/^R\$/i, "");
  if (AMBIGUOUS_COMMA.test(typed)) return Number.NaN;
  const n = parseDecimal(typed);
  if (n === null) return null;
  const cents = Math.round(n * 100);
  if (!(n >= 0) || Math.abs(n * 100 - cents) >= 1e-6) return Number.NaN;
  return cents;
}

/** 30000 → "300,00"; 150050 → "1.500,50". */
export function centsInput(cents: number): string {
  const reais = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${reais},${String(cents % 100).padStart(2, "0")}`;
}

/** 30000 → "R$ 300,00"; -5050 → "− R$ 50,50". */
export function fmtCents(cents: number): string {
  return `${cents < 0 ? "− " : ""}R$ ${centsInput(Math.abs(cents))}`;
}
