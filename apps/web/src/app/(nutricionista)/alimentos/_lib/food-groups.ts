import { TACO_GROUPS } from "@/lib/mock/seed/foods";
import type { Food } from "@/lib/mock/types";

/** Grupos da TACO + grupos usados nos alimentos próprios. */
export function foodGroups(foods: Food[]): string[] {
  const own = foods.filter((f) => f.source === "proprio" && f.group && !TACO_GROUPS.includes(f.group)).map((f) => f.group as string);
  return [...TACO_GROUPS, ...Array.from(new Set(own)).sort((a, b) => a.localeCompare(b, "pt-BR"))];
}
