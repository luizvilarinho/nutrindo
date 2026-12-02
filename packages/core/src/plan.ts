// Regras do plano (e do modelo): resolver itens com os alimentos, totais, congelar na publicação,
// conferência antes de publicar, situação da meta e resumo dos planos de um paciente.
// Rodam no servidor (publicação) e no cliente (totais ao vivo).
import type {
  Food,
  FoodSource,
  HouseholdMeasure,
  Meal,
  MealOption,
  NutrientKey,
  Nutrients,
  PatientGoal,
  Plan,
  PlanItem,
  PlanStatus,
  Substitution,
} from "./domain";
import { NUTRIENT_KEYS, compareToGoal, emptyNutrients, mergeSums, scaleNutrients, sumNutrients, type NutrientSum } from "./nutrition";
import { isValidGrams } from "./schemas";

const num = (n: number, maxDecimals: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: maxDecimals }).format(n);
const fmtGrams = (n: number) => `${num(n, 1)} g`;
const fmtQuantity = (n: number) => num(n, 2);

// ---------- resumo dos planos de um paciente ----------

export type PlanListStatus = "publicado" | "rascunho" | "sem-plano" | "nao-lido";

type PlanLike = { status: PlanStatus; updatedAt: string; publishedAt: string | null; firstOpenedAt: string | null };

export type PlanSummary<P extends PlanLike = Plan> = {
  current: P | null;
  drafts: P[];
  /** Versões arquivadas, mais recente primeiro. */
  history: P[];
  listStatus: PlanListStatus;
};

/** Resumo dos planos de um paciente (recebe só os planos dele). */
export function planSummary<P extends PlanLike>(plans: P[]): PlanSummary<P> {
  const current = plans.find((p) => p.status === "publicado") ?? null;
  const drafts = plans.filter((p) => p.status === "rascunho").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const history = plans
    .filter((p) => p.status === "arquivado")
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const listStatus: PlanListStatus = current
    ? current.firstOpenedAt
      ? "publicado"
      : "nao-lido"
    : drafts.length
      ? "rascunho"
      : "sem-plano";
  return { current, drafts, history, listStatus };
}

export type PlanGoalStatus = "sem-meta" | "atual" | "desatualizada" | "propria";

/**
 * Situação da meta do plano em relação à meta atual do paciente.
 * `desatualizada`: a cópia veio de uma versão antiga; `propria`: editada no plano.
 */
export function planGoalStatus(plan: Pick<Plan, "goal">, currentGoal: Pick<PatientGoal, "id"> | null): PlanGoalStatus {
  if (!plan.goal) return "sem-meta";
  if (plan.goal.editedInPlan) return "propria";
  if (!currentGoal || plan.goal.inheritedFromGoalId === currentGoal.id) return "atual";
  return "desatualizada";
}

// ---------- alimentos e cálculo ----------

export type ResolvedItem = {
  id: string;
  foodId: string;
  /** false quando o alimento foi excluído do catálogo (rascunho fica sem dados). */
  found: boolean;
  name: string;
  /** Texto para o paciente: "2 ovos cozidos", "1 colher de sopa de aveia", "50 g de arroz". */
  friendlyText: string;
  quantity: number;
  grams: number;
  measure: HouseholdMeasure | null;
  /** "2 unidades" ou null quando em gramas. */
  measureText: string | null;
  source: FoodSource | null;
  /** Nutrientes escalados para os gramas; null preservado. */
  nutrients: Nutrients;
  /** Nutrientes sem dado neste alimento. */
  missing: NutrientKey[];
  /** Quantidade fora de 0,1–5.000 g: fica fora do total. */
  invalid: boolean;
};

export type ResolvedPlanItem = ResolvedItem & { substitutions: ResolvedItem[] };

function friendlyTextOf(friendly: string, friendlyPlural: string | undefined, measure: HouseholdMeasure | null, quantity: number, grams: number): string {
  if (!measure) return `${fmtGrams(grams)} de ${friendly}`;
  const one = quantity === 1;
  const q = fmtQuantity(quantity);
  if (measure.label.startsWith("unidade")) {
    const suffix = (one ? measure.label : measure.plural).replace(/^unidades?/, "");
    return `${q} ${one ? friendly : (friendlyPlural ?? friendly)}${suffix}`;
  }
  return `${q} ${one ? measure.label : measure.plural} de ${friendly}`;
}

/** Resolve um item com o snapshot (versão publicada) ou com o alimento atual do catálogo. */
export function resolveItem(foods: Map<string, Food>, item: Substitution): ResolvedItem {
  const food = foods.get(item.foodId);
  const snap = item.snapshot;
  const name = snap?.name ?? food?.name ?? "Alimento removido do catálogo";
  const friendly = snap?.friendlyName ?? food?.friendlyName ?? name.toLowerCase();
  const friendlyPlural = snap?.friendlyPlural ?? food?.friendlyPlural;
  const per100g = snap?.per100g ?? food?.per100g ?? emptyNutrients();
  const measure = snap ? (snap.measure ?? null) : item.measureId ? (food?.measures.find((m) => m.id === item.measureId) ?? null) : null;
  const nutrients = scaleNutrients(per100g, item.grams);
  return {
    id: item.id,
    foodId: item.foodId,
    found: Boolean(snap || food),
    name,
    friendlyText: friendlyTextOf(friendly, friendlyPlural, measure, item.quantity, item.grams),
    quantity: item.quantity,
    grams: item.grams,
    measure,
    measureText: measure ? `${fmtQuantity(item.quantity)} ${item.quantity === 1 ? measure.label : measure.plural}` : null,
    source: snap?.source ?? food?.source ?? null,
    nutrients,
    missing: NUTRIENT_KEYS.filter((k) => per100g[k] == null),
    invalid: !isValidGrams(item.grams),
  };
}

function resolveItems(foods: Map<string, Food>, items: PlanItem[]): ResolvedPlanItem[] {
  return items.map((i) => ({ ...resolveItem(foods, i), substitutions: i.substitutions.map((s) => resolveItem(foods, s)) }));
}

/** Soma dos itens; item com quantidade inválida entra como ausente (total parcial com o nome dele). */
function sumItems(items: ResolvedItem[]): NutrientSum {
  return sumNutrients(items.map((i) => ({ name: i.name, nutrients: i.invalid ? emptyNutrients() : i.nutrients })));
}

export type ResolvedOption = {
  option: MealOption;
  /** "Opção 2", "Opção 3"... */
  label: string;
  items: ResolvedPlanItem[];
  totals: NutrientSum;
};

export type ResolvedMeal = {
  meal: Meal;
  /** Opção principal (a única que soma). */
  items: ResolvedPlanItem[];
  options: ResolvedOption[];
  totals: NutrientSum;
};

export function resolveMeal(foods: Map<string, Food>, meal: Meal): ResolvedMeal {
  const items = resolveItems(foods, meal.items);
  return {
    meal,
    items,
    options: meal.options.map((option, i) => {
      const oi = resolveItems(foods, option.items);
      return { option, label: `Opção ${i + 2}`, items: oi, totals: sumItems(oi) };
    }),
    totals: sumItems(items),
  };
}

export type ResolvedPlan = {
  meals: ResolvedMeal[];
  /** Soma do dia: só as opções principais; substituições e opções ficam fora. */
  totals: NutrientSum;
  byMeal: { mealId: string; name: string; time: string; kcal: number; partial: boolean }[];
};

/**
 * Resolve refeições (plano ou modelo). Mantém a ordem do array (a do construtor);
 * `byTime` ordena por horário (área do paciente, PDF).
 */
export function resolveMeals(foods: Map<string, Food>, meals: Meal[], options: { byTime?: boolean } = {}): ResolvedPlan {
  const ordered = options.byTime ? [...meals].sort((a, b) => a.time.localeCompare(b.time)) : meals;
  const resolved = ordered.map((m) => resolveMeal(foods, m));
  return {
    meals: resolved,
    totals: mergeSums(resolved.map((m) => m.totals)),
    byMeal: resolved.map((m) => ({
      mealId: m.meal.id,
      name: m.meal.name,
      time: m.meal.time,
      kcal: m.totals.totals.kcal,
      partial: m.totals.missing.kcal.length > 0,
    })),
  };
}

/** Copia nome e valores dos alimentos para dentro dos itens (publicação). */
export function freezeMeals(foods: Map<string, Food>, meals: Meal[]): Meal[] {
  const freeze = <T extends Substitution>(item: T): T => {
    const food = foods.get(item.foodId);
    if (!food) return item;
    const measure = item.measureId ? food.measures.find((m) => m.id === item.measureId) : undefined;
    return {
      ...item,
      snapshot: {
        name: food.name,
        friendlyName: food.friendlyName,
        friendlyPlural: food.friendlyPlural,
        source: food.source,
        per100g: { ...food.per100g },
        measure: measure ? { ...measure } : undefined,
      },
    };
  };
  const freezeItem = (i: PlanItem): PlanItem => ({ ...freeze(i), substitutions: i.substitutions.map(freeze) });
  return meals.map((m) => ({
    ...m,
    items: m.items.map(freezeItem),
    options: m.options.map((o) => ({ ...o, items: o.items.map(freezeItem) })),
  }));
}

export type PublishCheck = { errors: string[]; warnings: string[] };

/** Bloqueios e avisos antes de publicar. */
export function validateForPublish(foods: Map<string, Food>, plan: Pick<Plan, "meals">): PublishCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (plan.meals.length === 0) errors.push("O plano não tem refeições.");
  const resolved = resolveMeals(foods, plan.meals);
  const unreviewed = new Set<string>();
  /** Refeições com item ou substituição de alimento excluído do catálogo (sairia sem dados na versão publicada). */
  const removedIn = new Set<string>();
  for (const m of resolved.meals) {
    if (m.items.length === 0) errors.push(`A refeição "${m.meal.name}" não tem alimentos.`);
    const all = [...m.items, ...m.options.flatMap((o) => o.items)];
    for (const i of all) {
      const rows = [i, ...i.substitutions];
      for (const r of rows) {
        if (r.invalid) errors.push(`Quantidade inválida em "${r.name}" (${m.meal.name}).`);
        if (!r.found) removedIn.add(m.meal.name);
        if (r.measure && !r.measure.reviewed) unreviewed.add(`${r.measure.label} de ${r.name}`);
      }
    }
    m.options.forEach((o) => {
      if (o.items.length === 0) errors.push(`A ${o.label} de "${m.meal.name}" não tem alimentos.`);
    });
  }
  // Só alimentos sem dado: item com quantidade inválida já aparece como bloqueio.
  const partialNames = new Set(resolved.meals.flatMap((m) => m.items.filter((i) => !i.invalid && i.missing.length > 0).map((i) => i.name)));
  if (partialNames.size) {
    warnings.push(`Totais parciais: ${Array.from(partialNames).join(", ")} sem todos os nutrientes informados.`);
  }
  if (unreviewed.size) warnings.push(`Medidas caseiras ainda não conferidas: ${Array.from(unreviewed).join("; ")}.`);
  if (removedIn.size) {
    errors.push(`Troque ou remova os itens de alimento excluído do catálogo (${Array.from(removedIn).join(", ")}).`);
  }
  return { errors, warnings };
}

/** "+12 kcal", "−150 kcal", "0 kcal". */
function signedKcal(n: number): string {
  const r = Math.round(n);
  if (r === 0) return "0 kcal";
  return `${r > 0 ? "+" : "−"}${num(Math.abs(r), 0)} kcal`;
}

/** Conferência antes de publicar: os bloqueios e avisos de `validateForPublish` mais os avisos da meta. */
export function publishChecks(foods: Map<string, Food>, plan: Pick<Plan, "meals" | "goal">): PublishCheck {
  const result = validateForPublish(foods, plan);
  if (plan.meals.length === 0) return result;
  const warnings = [...result.warnings];
  if (!plan.goal) {
    warnings.push("Este plano não tem meta.");
  } else {
    const cmp = compareToGoal(resolveMeals(foods, plan.meals).totals.totals.kcal, plan.goal.kcal);
    if (cmp.status !== "na-faixa") {
      warnings.push(`Energia ${num(Math.round(Math.abs(cmp.pct)), 0)}% ${cmp.status} da meta (${signedKcal(cmp.diff)}).`);
    }
  }
  return { errors: result.errors, warnings };
}
