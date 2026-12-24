import { type Food, normalize, type PlanItem, kcalRange, resolveDays, type ResolvedDay, type Template, weekAverage } from "@nutrindo/core";

export type TemplateSummary = {
  template: Template;
  /** Uma entrada por dieta (uma só quando o plano é igual todos os dias). */
  days: ResolvedDay[];
  /** Energia do dia; com mais de uma dieta, a menor (`kcalMax` é a maior) e os macros são a média da semana. */
  kcal: number;
  kcalMax: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Falta energia ou algum macro em algum item que soma. */
  partial: boolean;
  /** Texto do aviso de total parcial ("Granola sem dado", "1 alimento não está mais no catálogo"). */
  partialText: string | null;
  /** Alimentos da opção principal de todas as refeições. */
  itemCount: number;
  /** Horário da primeira refeição. */
  time: string | null;
  /** Nome, descrição e alimentos, sem acento (para a busca). */
  searchText: string;
};

const REMOVED = "Alimento removido do catálogo";

/** Totais e dados de lista de um modelo, com os valores atuais do catálogo. */
export function summarizeTemplate(foods: Map<string, Food>, template: Template): TemplateSummary {
  const days = resolveDays(foods, template, { byTime: true });
  const { totals } = weekAverage(days) ?? days[0].plan.totals;
  const { kcal, kcalMax } = kcalRange(days);
  const names = new Set(days.flatMap(({ plan: { totals: t } }) => [...t.missing.kcal, ...t.missing.proteinG, ...t.missing.carbsG, ...t.missing.fatG]));
  const removed = days.flatMap((d) => d.plan.meals).flatMap((m) => m.items).filter((i) => !i.found).length;
  names.delete(REMOVED);
  const parts: string[] = [];
  if (names.size) parts.push(`Sem todos os dados: ${Array.from(names).join(", ")}`);
  if (removed) parts.push(removed === 1 ? "1 alimento não está mais no catálogo" : `${removed} alimentos não estão mais no catálogo`);

  const foodText: string[] = [];
  const collect = (items: PlanItem[]) => {
    for (const i of items) {
      for (const id of [i.foodId, ...i.substitutions.map((s) => s.foodId)]) {
        const f = foods.get(id);
        if (f) foodText.push(f.name, f.friendlyName ?? "");
      }
    }
  };
  for (const m of template.meals) {
    collect(m.items);
    for (const o of m.options) collect(o.items);
  }

  return {
    template,
    days,
    kcal,
    kcalMax,
    proteinG: totals.proteinG,
    carbsG: totals.carbsG,
    fatG: totals.fatG,
    partial: parts.length > 0,
    partialText: parts.length ? parts.join(". ") : null,
    itemCount: template.meals.reduce((n, m) => n + m.items.length, 0),
    time: days[0].plan.meals[0]?.meal.time ?? null,
    searchText: normalize([template.name, template.description, ...foodText].join(" ")),
  };
}

export const TEMPLATE_KIND_LABELS: Record<Template["kind"], string> = {
  plano: "Modelo de plano",
  refeicao: "Modelo de refeição",
};
