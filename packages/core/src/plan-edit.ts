// Funções puras de edição do rascunho: receitas `(plan) => plan` usadas pelo construtor.
import type { DietDay, Food, HouseholdMeasure, Meal, MealOption, Plan, PlanItem, Substitution } from "./domain";
import { newLocalId } from "./ids";
import { MAX_DAYS, mealsOfDay } from "./plan-days";
import { isValidGrams, parseDecimal } from "./schemas";

/** Alternativas por refeição além da Opção 1 (limite de 5 opções no total). */
export const MAX_EXTRA_OPTIONS = 4;

export const STANDARD_MEALS: [name: string, time: string][] = [
  ["Café da manhã", "07:00"],
  ["Almoço", "12:30"],
  ["Lanche da tarde", "16:00"],
  ["Jantar", "19:30"],
];

/** Onde fica uma linha: refeição, opção (null = Opção 1), item e, se for substituição, o id dela. */
export type RowPath = { mealId: string; optionId: string | null; itemId: string; subId?: string };

const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------- quantidade ----------

/** Aceita "1,5", "1.5", "1.000" (mil), "1/2" e "1 1/2". Vazio → null; texto inválido ou negativo → NaN. */
export function parseQuantity(text: string): number | null {
  const s = text.trim();
  if (s === "") return null;
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s);
  if (mixed) return Number(mixed[3]) === 0 ? Number.NaN : Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(s);
  if (frac) return Number(frac[2]) === 0 ? Number.NaN : Number(frac[1]) / Number(frac[2]);
  const n = parseDecimal(s);
  return n !== null && n < 0 ? Number.NaN : n;
}

/** Valor gravado para o texto digitado: o número, ou 0 quando vazio/inválido (o item fica fora do total). */
export function committedQuantity(text: string): number {
  const n = parseQuantity(text);
  return n == null || Number.isNaN(n) || n <= 0 ? 0 : Math.round(n * 100) / 100;
}

export function measureOf(food: Food | undefined, measureId: string | null): HouseholdMeasure | null {
  if (!food || !measureId) return null;
  return food.measures.find((m) => m.id === measureId) ?? null;
}

/** Gramas efetivos: quantidade × gramas da medida (1 casa) ou a própria quantidade em gramas. */
export function gramsFor(food: Food | undefined, quantity: number, measureId: string | null): number {
  const m = measureOf(food, measureId);
  return m ? round1(quantity * m.grams) : quantity;
}

/**
 * Nova quantidade digitada: recalcula os gramas pela unidade atual.
 * Se a medida não existe mais (ou o alimento saiu do catálogo), mantém os gramas por unidade do item.
 */
export function withQuantity<T extends Substitution>(row: T, food: Food | undefined, quantity: number): T {
  if (row.measureId && !measureOf(food, row.measureId) && row.quantity > 0) {
    return { ...row, quantity, grams: round1((row.grams / row.quantity) * quantity), gramsOverride: false };
  }
  return { ...row, quantity, grams: gramsFor(food, quantity, row.measureId), gramsOverride: false };
}

/** Troca a unidade mantendo os gramas e convertendo o número (1 casa). */
export function withUnit<T extends Substitution>(row: T, food: Food | undefined, measureId: string | null): T {
  const m = measureOf(food, measureId);
  const grams = isValidGrams(row.grams) ? row.grams : m ? m.grams : 100;
  if (!m) return { ...row, measureId: null, quantity: round1(grams), grams: round1(grams), gramsOverride: false };
  const quantity = Math.max(0.1, round1(grams / m.grams));
  return { ...row, measureId: m.id, quantity, grams: round1(quantity * m.grams), gramsOverride: false };
}

/** Entrada padrão: 1 unidade da primeira medida conferida; sem ela, 100 g. */
function defaultEntry(food: Food): Pick<Substitution, "quantity" | "measureId" | "grams"> {
  const m = food.measures.find((x) => x.reviewed);
  return m ? { quantity: 1, measureId: m.id, grams: m.grams } : { quantity: 100, measureId: null, grams: 100 };
}

export function createItem(food: Food): PlanItem {
  return { id: newLocalId("it"), foodId: food.id, ...defaultEntry(food), substitutions: [] };
}

/**
 * Substituto com a quantidade que iguala as kcal do principal, arredondada para meia medida conferida
 * ou para múltiplos de 5 g. Sem kcal em um dos dois, 100 g.
 */
export function createSubstitution(food: Food, principalKcal: number | null): Substitution {
  const id = newLocalId("it");
  const per100 = food.per100g.kcal;
  if (principalKcal == null || principalKcal <= 0 || per100 == null || per100 <= 0) {
    return { id, foodId: food.id, quantity: 100, measureId: null, grams: 100 };
  }
  const target = (principalKcal * 100) / per100;
  const m = food.measures.find((x) => x.reviewed);
  if (m) {
    const quantity = Math.max(0.5, Math.round((target / m.grams) * 2) / 2);
    const grams = round1(quantity * m.grams);
    if (grams <= 5000) return { id, foodId: food.id, quantity, measureId: m.id, grams };
  }
  const grams = Math.min(5000, Math.max(5, Math.round(target / 5) * 5));
  return { id, foodId: food.id, quantity: grams, measureId: null, grams };
}

// ---------- navegação na árvore ----------

export function mapMeal(plan: Plan, mealId: string, fn: (m: Meal) => Meal): Plan {
  return { ...plan, meals: plan.meals.map((m) => (m.id === mealId ? fn(m) : m)) };
}

export function mapOption(meal: Meal, optionId: string, fn: (o: MealOption) => MealOption): Meal {
  return { ...meal, options: meal.options.map((o) => (o.id === optionId ? fn(o) : o)) };
}

/** Aplica `fn` à lista de itens da Opção 1 (optionId null) ou de uma opção alternativa. */
export function mapItems(plan: Plan, mealId: string, optionId: string | null, fn: (items: PlanItem[]) => PlanItem[]): Plan {
  return mapMeal(plan, mealId, (m) => (optionId ? mapOption(m, optionId, (o) => ({ ...o, items: fn(o.items) })) : { ...m, items: fn(m.items) }));
}

export function mapItem(plan: Plan, path: RowPath, fn: (item: PlanItem) => PlanItem): Plan {
  return mapItems(plan, path.mealId, path.optionId, (items) => items.map((i) => (i.id === path.itemId ? fn(i) : i)));
}

/** Aplica `fn` ao item ou à substituição indicada pelo caminho. */
export function mapRow(plan: Plan, path: RowPath, fn: (row: Substitution) => Substitution): Plan {
  return mapItem(plan, path, (item) => {
    if (!path.subId) {
      const { substitutions, ...row } = item;
      return { ...fn(row), substitutions };
    }
    return { ...item, substitutions: item.substitutions.map((s) => (s.id === path.subId ? fn(s) : s)) };
  });
}

function moveIn<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(index, 1);
  next.splice(to, 0, x!);
  return next;
}

// ---------- refeições ----------

function nextTime(meals: Meal[]): string {
  const last = meals.map((m) => m.time).sort().pop();
  if (!last) return "12:00";
  const [h = 0, min = 0] = last.split(":").map(Number);
  const total = Math.min(23 * 60 + 30, h * 60 + min + 180);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function blankMeal(name: string, time: string): Meal {
  return { id: newLocalId("ml"), name, time, items: [], notes: "", options: [] };
}

/** Põe a refeição na dieta; sem `dayId`, tira a marca (plano de dieta única). */
function withDay(meal: Meal, dayId: string | null | undefined): Meal {
  const { dayId: _d, ...rest } = meal;
  void _d;
  return dayId ? { ...rest, dayId } : rest;
}

/** Acrescenta uma refeição em branco no fim da dieta. Devolve o plano e o id da refeição. */
export function addBlankMeal(plan: Plan, dayId: string | null = null): { plan: Plan; mealId: string } {
  const meal = withDay(blankMeal("Nova refeição", nextTime(mealsOfDay(plan, dayId))), dayId);
  return { plan: { ...plan, meals: [...plan.meals, meal] }, mealId: meal.id };
}

export function addStandardMeals(plan: Plan, dayId: string | null = null): Plan {
  return { ...plan, meals: [...plan.meals, ...STANDARD_MEALS.map(([name, time]) => withDay(blankMeal(name, time), dayId))] };
}

/** Cópia de refeições (de um modelo) no fim da dieta, com ids novos. */
export function insertMeals(plan: Plan, meals: Meal[], dayId: string | null = null): { plan: Plan; mealIds: string[] } {
  const copies = cloneMeals(meals).map((m) => withDay(m, dayId));
  return { plan: { ...plan, meals: [...plan.meals, ...copies] }, mealIds: copies.map((m) => m.id) };
}

export function removeMeal(plan: Plan, mealId: string): Plan {
  return { ...plan, meals: plan.meals.filter((m) => m.id !== mealId) };
}

/** Ordena só as refeições da dieta, sem mexer no lugar das outras. */
export function sortMealsByTime(plan: Plan, dayId: string | null = null): Plan {
  const own = mealsOfDay(plan, dayId);
  const ids = new Set(own.map((m) => m.id));
  const sorted = [...own].sort((a, b) => a.time.localeCompare(b.time));
  return { ...plan, meals: plan.meals.map((m) => (ids.has(m.id) ? sorted.shift()! : m)) };
}

export function isSortedByTime(plan: Plan, dayId: string | null = null): boolean {
  const meals = mealsOfDay(plan, dayId);
  return meals.every((m, i) => i === 0 || meals[i - 1]!.time.localeCompare(m.time) <= 0);
}

// ---------- dietas ----------

/**
 * Nova dieta, sem dia marcado. `copyFrom` ausente: em branco; id (ou null, a dieta única): cópia das refeições.
 * Na primeira vez, a dieta que já existia vira a "Dieta 1" e continua valendo todos os dias.
 */
export function addDay(plan: Plan, options: { copyFrom?: string | null } = {}): { plan: Plan; dayId: string } {
  let days = plan.days;
  let meals = plan.meals;
  let copyFrom = options.copyFrom;
  if (!days) {
    const first: DietDay = { id: newLocalId("dt"), name: "Dieta 1", weekdays: [0, 1, 2, 3, 4, 5, 6] };
    days = [first];
    meals = meals.map((m) => withDay(m, first.id));
    if (copyFrom === null) copyFrom = first.id;
  }
  if (days.length >= MAX_DAYS) return { plan, dayId: days.at(-1)!.id };
  const dayId = newLocalId("dt");
  const source = copyFrom === undefined ? [] : meals.filter((m) => m.dayId === copyFrom);
  return {
    plan: {
      ...plan,
      days: [...days, { id: dayId, name: freeDayName(days), weekdays: [] }],
      meals: [...meals, ...cloneMeals(source).map((m) => withDay(m, dayId))],
    },
    dayId,
  };
}

/** "Dieta N", com o menor N livre. */
export function freeDayName(days: DietDay[]): string {
  let n = 1;
  while (days.some((d) => d.name.trim() === `Dieta ${n}`)) n += 1;
  return `Dieta ${n}`;
}

function mapDays(plan: Plan, fn: (day: DietDay) => DietDay): Plan {
  return plan.days ? { ...plan, days: plan.days.map(fn) } : plan;
}

export function renameDay(plan: Plan, dayId: string, name: string): Plan {
  return mapDays(plan, (d) => (d.id === dayId ? { ...d, name } : d));
}

/** Tira a dieta e as refeições dela. Sobrando uma, ela volta a valer todos os dias. */
export function removeDay(plan: Plan, dayId: string): Plan {
  if (!plan.days) return plan;
  const { days: all, ...rest } = plan;
  const days = all.filter((d) => d.id !== dayId);
  const meals = plan.meals.filter((m) => m.dayId !== dayId);
  return days.length > 1 ? { ...rest, days, meals } : { ...rest, meals: meals.map((m) => withDay(m, null)) };
}

/** Marca o dia da semana na dieta (tirando-o da outra); se já era dela, desmarca. */
export function toggleWeekday(plan: Plan, dayId: string, weekday: number): Plan {
  return mapDays(plan, (d) => {
    const others = d.weekdays.filter((w) => w !== weekday);
    const add = d.id === dayId && !d.weekdays.includes(weekday);
    return { ...d, weekdays: add ? [...others, weekday].sort((a, b) => a - b) : others };
  });
}

// ---------- itens e substituições ----------

export function addItem(plan: Plan, mealId: string, optionId: string | null, item: PlanItem): Plan {
  return mapItems(plan, mealId, optionId, (items) => [...items, item]);
}

export function removeItem(plan: Plan, mealId: string, optionId: string | null, itemId: string): Plan {
  return mapItems(plan, mealId, optionId, (items) => items.filter((i) => i.id !== itemId));
}

export function addSubstitution(plan: Plan, path: RowPath, sub: Substitution): Plan {
  return mapItem(plan, path, (item) => ({ ...item, substitutions: [...item.substitutions, sub] }));
}

export function removeSubstitution(plan: Plan, path: RowPath & { subId: string }): Plan {
  return mapItem(plan, path, (item) => ({ ...item, substitutions: item.substitutions.filter((s) => s.id !== path.subId) }));
}

/** "Tornar principal": a substituição vira o item e o item vira substituição no lugar dela. */
export function promoteSubstitution(plan: Plan, path: RowPath & { subId: string }): Plan {
  return mapItem(plan, path, (item) => {
    const sub = item.substitutions.find((s) => s.id === path.subId);
    if (!sub) return item;
    const { substitutions, id, ...principal } = item;
    return {
      ...sub,
      id,
      substitutions: substitutions.map((s) => (s.id === sub.id ? { ...principal, id: sub.id } : s)),
    };
  });
}

// ---------- opções de refeição ----------

export function addBlankOption(plan: Plan, mealId: string): { plan: Plan; optionId: string } {
  const optionId = newLocalId("op");
  return { plan: mapMeal(plan, mealId, (m) => ({ ...m, options: [...m.options, { id: optionId, items: [], notes: "" }] })), optionId };
}

function cloneItem(i: PlanItem): PlanItem {
  return { ...i, id: newLocalId("it"), substitutions: i.substitutions.map((s) => ({ ...s, id: newLocalId("it") })) };
}

export function duplicateOption(plan: Plan, mealId: string, optionId: string): Plan {
  return mapMeal(plan, mealId, (m) => {
    const i = m.options.findIndex((o) => o.id === optionId);
    if (i < 0) return m;
    const src = m.options[i]!;
    const options = [...m.options];
    options.splice(i + 1, 0, { id: newLocalId("op"), items: src.items.map(cloneItem), notes: src.notes });
    return { ...m, options };
  });
}

export function moveOption(plan: Plan, mealId: string, optionId: string, delta: -1 | 1): Plan {
  return mapMeal(plan, mealId, (m) => ({ ...m, options: moveIn(m.options, m.options.findIndex((o) => o.id === optionId), delta) }));
}

export function removeOption(plan: Plan, mealId: string, optionId: string): Plan {
  return mapMeal(plan, mealId, (m) => ({ ...m, options: m.options.filter((o) => o.id !== optionId) }));
}

// ---------- cópias e reorganização ----------

/**
 * Copia refeições sem snapshot (rascunhos e modelos usam os valores atuais), com ids novos.
 * `keepIds`: a cópia é uma nova versão do plano do mesmo paciente. O check-in é único por dia e id da
 * refeição; trocar o id faria os registros do dia sumirem da tela e contarem em dobro.
 */
export function cloneMeals(meals: Meal[], keepNotes = true, keepIds = false): Meal[] {
  const sub = (s: Substitution): Substitution => {
    const { snapshot: _s, ...rest } = s;
    void _s;
    return { ...rest, id: newLocalId("it") };
  };
  const item = (i: PlanItem): PlanItem => ({ ...sub(i), substitutions: i.substitutions.map(sub) });
  return meals.map((m) => ({
    ...m,
    id: keepIds ? m.id : newLocalId("ml"),
    notes: keepNotes ? m.notes : "",
    items: m.items.map(item),
    options: m.options.map((o) => ({ ...o, id: newLocalId("op"), notes: keepNotes ? o.notes : "", items: o.items.map(item) })),
  }));
}

/** Troca de lugar com a refeição vizinha da mesma dieta. */
export function moveMeal(plan: Plan, mealId: string, delta: -1 | 1): Plan {
  const dayId = plan.meals.find((m) => m.id === mealId)?.dayId ?? null;
  const own = mealsOfDay(plan, dayId);
  const ids = new Set(own.map((m) => m.id));
  const moved = [...moveIn(own, own.findIndex((m) => m.id === mealId), delta)];
  return { ...plan, meals: plan.meals.map((m) => (ids.has(m.id) ? moved.shift()! : m)) };
}

/** Cópia da refeição logo abaixo dela, com "(cópia)" no nome. */
export function duplicateMeal(plan: Plan, mealId: string): Plan {
  const i = plan.meals.findIndex((m) => m.id === mealId);
  if (i < 0) return plan;
  const [copy] = cloneMeals([plan.meals[i]!]);
  const meals = [...plan.meals];
  meals.splice(i + 1, 0, { ...copy!, name: `${copy!.name} (cópia)` });
  return { ...plan, meals };
}

export function moveItem(plan: Plan, mealId: string, itemId: string, delta: -1 | 1, optionId: string | null = null): Plan {
  return mapItems(plan, mealId, optionId, (items) => moveIn(items, items.findIndex((i) => i.id === itemId), delta));
}

/** Cópia do item (com as substituições) logo abaixo dele. */
export function duplicateItem(plan: Plan, mealId: string, itemId: string, optionId: string | null = null): Plan {
  return mapItems(plan, mealId, optionId, (items) => {
    const i = items.findIndex((x) => x.id === itemId);
    if (i < 0) return items;
    const src = items[i]!;
    const copy: PlanItem = { ...src, id: newLocalId("it"), substitutions: src.substitutions.map((s) => ({ ...s, id: newLocalId("it") })) };
    const next = [...items];
    next.splice(i + 1, 0, copy);
    return next;
  });
}

/** "Duplicar a Opção 1": cria uma opção alternativa com a cópia dos itens principais. */
export function duplicateMealOption(plan: Plan, mealId: string): Plan {
  return mapMeal(plan, mealId, (m) => {
    const [copy] = cloneMeals([{ ...m, options: [] }]);
    return { ...m, options: [...m.options, { id: newLocalId("op"), items: copy!.items, notes: m.notes }] };
  });
}

/** "Tornar principal": troca os itens e a orientação da opção com os da opção principal. */
export function promoteMealOption(plan: Plan, mealId: string, optionId: string): Plan {
  return mapMeal(plan, mealId, (m) => {
    const opt = m.options.find((o) => o.id === optionId);
    if (!opt) return m;
    return {
      ...m,
      items: opt.items,
      notes: opt.notes,
      options: m.options.map((o) => (o.id === optionId ? { ...o, items: m.items, notes: m.notes } : o)),
    };
  });
}

// ---------- apoio ----------

/** Até `limit` alimentos usados recentemente nos planos (mais recentes primeiro). */
export function recentFoodIds(plans: Pick<Plan, "meals" | "updatedAt">[], limit = 5): string[] {
  const out: string[] = [];
  const sorted = [...plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const p of sorted) {
    for (const m of [...p.meals].reverse()) {
      for (const i of [...m.items].reverse()) {
        if (!out.includes(i.foodId)) out.push(i.foodId);
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

/** Nº de alimentos (itens principais e de opções, sem contar substituições). */
export function countFoods(meals: Meal[]): number {
  return meals.reduce((n, m) => n + m.items.length + m.options.reduce((k, o) => k + o.items.length, 0), 0);
}

/** Ids dos alimentos das refeições (itens, substituições e opções), sem repetir. */
export function mealFoodIds(meals: Meal[]): string[] {
  const ids = new Set<string>();
  const add = (items: PlanItem[]) => {
    for (const i of items) {
      ids.add(i.foodId);
      for (const s of i.substitutions) ids.add(s.foodId);
    }
  };
  for (const m of meals) {
    add(m.items);
    for (const o of m.options) add(o.items);
  }
  return Array.from(ids);
}
