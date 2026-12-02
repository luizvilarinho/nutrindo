import type { Food, FoodSource } from "./mock/types";

/** Minúsculas, sem acento e sem pontuação. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Distância de edição limitada a 1 (true se ≤ 1). */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (la > lb) i++;
    else if (lb > la) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (la - i) + (lb - j) <= 1;
}

/** Pontua um termo contra o texto: 3 prefixo de palavra, 2 trecho, 1 aproximado (1 erro), 0 nada. */
function scoreTerm(term: string, text: string, words: string[]): number {
  if (words.some((w) => w.startsWith(term))) return 3;
  if (text.includes(term)) return 2;
  if (term.length >= 4) {
    for (const w of words) {
      if (withinOneEdit(term, w) || (w.length > term.length && withinOneEdit(term, w.slice(0, term.length)))) return 1;
    }
  }
  return 0;
}

export type FoodSearchOptions = {
  source?: FoodSource;
  /** `undefined` = todos; `null` = só sem grupo. */
  group?: string | null;
  limit?: number;
};

/**
 * Busca tolerante a acento e a um erro de digitação ("pao" acha "Pão", "fejao" acha "Feijão").
 * Exclui alimentos `pendente`. Ordena prefixo > trecho > aproximado.
 */
export function searchFoods(foods: Food[], query: string, options: FoodSearchOptions = {}): Food[] {
  const { source, group, limit } = options;
  const terms = normalize(query).split(" ").filter(Boolean);
  const scored: { food: Food; score: number }[] = [];
  for (const food of foods) {
    if (food.status === "pendente") continue;
    if (source && food.source !== source) continue;
    if (group !== undefined && food.group !== group) continue;
    if (terms.length === 0) {
      scored.push({ food, score: 0 });
      continue;
    }
    const text = normalize(`${food.name} ${food.friendlyName ?? ""}`);
    const words = text.split(" ");
    let total = 0;
    let ok = true;
    for (const term of terms) {
      const s = scoreTerm(term, text, words);
      if (s === 0) {
        ok = false;
        break;
      }
      total += s;
    }
    // Nome que começa pelo primeiro termo vem antes ("pao" → "Pão, trigo..." antes de "Fruta-pão").
    if (ok && words[0].startsWith(terms[0])) total += 1;
    if (ok) scored.push({ food, score: total });
  }
  // Sem busca, ordem alfabética; com busca, relevância e depois nomes mais curtos.
  if (terms.length === 0) scored.sort((a, b) => a.food.name.localeCompare(b.food.name, "pt-BR"));
  else scored.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length || a.food.name.localeCompare(b.food.name, "pt-BR"));
  const result = scored.map((s) => s.food);
  return limit ? result.slice(0, limit) : result;
}

/** Todos os termos da busca aparecem no texto (sem acento/maiúscula). Busca vazia casa tudo. */
export function matchesText(text: string, query: string): boolean {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (terms.length === 0) return true;
  const t = normalize(text);
  return terms.every((term) => t.includes(term));
}
