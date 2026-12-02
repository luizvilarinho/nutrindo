// Seletores puros sobre o MockDb: (db, ...) => valor. Não alteram o db.
import { addDays, daysBetween, daysSince, fmtGrams, fmtQuantity, fmtTime, toISODate } from "../format";
import { matchesText } from "../food-search";
import { NUTRIENT_KEYS, emptyNutrients, mergeSums, scaleNutrients, sumNutrients, type NutrientSum } from "../nutrition";
import { isValidGrams } from "../validation";
import type {
  CheckIn,
  Consent,
  Food,
  FoodSource,
  HouseholdMeasure,
  Meal,
  MealOption,
  MockDb,
  NutrientKey,
  Nutrients,
  Patient,
  PatientGoal,
  Plan,
  PlanItem,
  Substitution,
  Template,
} from "./types";

// ---------- pacientes ----------

export function getPatient(db: MockDb, id: string): Patient | null {
  return db.patients.find((p) => p.id === id) ?? null;
}

/** Meta atual = a versão mais recente. */
export function currentGoal(patient: Patient): PatientGoal | null {
  return patient.goals.length ? patient.goals[patient.goals.length - 1] : null;
}

/** Avaliação mais recente (por data). */
export function latestAssessment(patient: Patient) {
  return [...patient.assessments].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export type AccessStatus = "ativo" | "convite-pendente" | "convite-expirado" | "sem-convite" | "inativo";

export function accessStatus(patient: Patient): AccessStatus {
  if (!patient.active) return "inativo";
  const inv = patient.invite;
  if (!inv || inv.status === "revogado") return "sem-convite";
  if (inv.status === "aceito") return "ativo";
  if (inv.status === "expirado") return "convite-expirado";
  return "convite-pendente";
}

export type PlanListStatus = "publicado" | "rascunho" | "sem-plano" | "nao-lido";

/** Foco da lista: quem precisa de atenção (por motivo) ou quem ainda não tem plano publicado. */
export type PatientFocus = "todos" | "atencao" | "sem-checkin" | "pouco-registro" | "nao-lido" | "sem-plano";

export type PatientSort = "nome" | "adesao" | "checkin";

export type PatientListFilter = {
  query?: string;
  situation?: "ativos" | "inativos" | "todos";
  plan?: "todos" | PlanListStatus;
  focus?: PatientFocus;
  access?: "todos" | Exclude<AccessStatus, "inativo">;
  /** `adesao`: menor % de seguidas primeiro; `checkin`: último check-in mais antigo primeiro. */
  sort?: PatientSort;
};

/** Ordena por uma chave; `null` vai para o fim; empate por nome. */
function sortByKey<T extends string | number>(list: Patient[], key: (p: Patient) => T | null): Patient[] {
  const keys = new Map(list.map((p) => [p.id, key(p)]));
  return list.sort((a, b) => {
    const x = keys.get(a.id) ?? null;
    const y = keys.get(b.id) ?? null;
    if (x === null || y === null) return x === y ? a.name.localeCompare(b.name, "pt-BR") : x === null ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : 0) || a.name.localeCompare(b.name, "pt-BR");
  });
}

export function listPatients(db: MockDb, filter: PatientListFilter = {}, now: Date = new Date()): Patient[] {
  const { query = "", situation = "ativos", plan = "todos", focus = "todos", access = "todos", sort = "nome" } = filter;
  const reasons = focus === "todos" || focus === "sem-plano" ? null : new Map(attentionList(db, now).map((e) => [e.patient.id, e.reason]));
  const list = db.patients
    .filter((p) => (situation === "todos" ? true : situation === "ativos" ? p.active : !p.active))
    .filter((p) => matchesText(p.name, query))
    .filter((p) => {
      if (plan === "todos") return true;
      const s = planSummary(db, p.id);
      if (plan === "publicado") return s.current !== null;
      if (plan === "rascunho") return s.drafts.length > 0;
      if (plan === "nao-lido") return s.current !== null && !s.current.firstOpenedAt;
      return s.current === null && s.drafts.length === 0;
    })
    .filter((p) => {
      if (focus === "todos") return true;
      if (focus === "sem-plano") return planSummary(db, p.id).current === null;
      const reason = reasons?.get(p.id);
      return focus === "atencao" ? reason !== undefined : reason === focus;
    })
    .filter((p) => access === "todos" || accessStatus(p) === access);

  if (sort === "adesao") return sortByKey(list, (p) => adherence(db, p.id, 7, now).followedPct);
  // Sem check-in, conta desde a publicação do plano vigente; sem plano, vai para o fim.
  if (sort === "checkin") return sortByKey(list, (p) => lastCheckIn(db, p.id)?.at ?? planSummary(db, p.id).current?.publishedAt ?? null);
  return list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Falta o aceite LGPD ou, no atendimento a distância, o TCLE. Sem eles o paciente não entra na área dele. */
export function patientNeedsConsent(p: Patient): boolean {
  const has = (k: Consent["kind"]) => p.consents.some((c) => c.kind === k);
  return !has("lgpd") || (p.remoteCare && !has("tcle"));
}

/** Token do convite que ainda serve para dar o aceite (pendente ou já aceito), ou null. */
export function usableInviteToken(p: Patient): string | null {
  return p.invite && (p.invite.status === "pendente" || p.invite.status === "aceito") ? p.invite.token : null;
}

export function inviteByToken(db: MockDb, token: string) {
  const patient = db.patients.find((p) => p.invite?.token === token);
  return patient && patient.invite ? { patient, invite: patient.invite } : null;
}

// ---------- planos ----------

export function getPlan(db: MockDb, id: string): Plan | null {
  return db.plans.find((p) => p.id === id) ?? null;
}

export type PlanSummary = {
  current: Plan | null;
  drafts: Plan[];
  /** Versões arquivadas, mais recente primeiro. */
  history: Plan[];
  listStatus: PlanListStatus;
};

export function planSummary(db: MockDb, patientId: string): PlanSummary {
  const mine = db.plans.filter((p) => p.patientId === patientId);
  const current = mine.find((p) => p.status === "publicado") ?? null;
  const drafts = mine.filter((p) => p.status === "rascunho").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const history = mine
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
export function planGoalStatus(db: MockDb, plan: Plan): PlanGoalStatus {
  if (!plan.goal) return "sem-meta";
  if (plan.goal.editedInPlan) return "propria";
  const patient = getPatient(db, plan.patientId);
  const goal = patient ? currentGoal(patient) : null;
  if (!goal || plan.goal.inheritedFromGoalId === goal.id) return "atual";
  return "desatualizada";
}

export function templatesByKind(db: MockDb, kind: Template["kind"]): Template[] {
  return db.templates.filter((t) => t.kind === kind).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Planos (qualquer status) que usam o alimento em itens, substituições ou opções. */
export function plansUsingFood(db: MockDb, foodId: string): Plan[] {
  const uses = (items: PlanItem[]) => items.some((i) => i.foodId === foodId || i.substitutions.some((s) => s.foodId === foodId));
  return db.plans.filter((p) => p.meals.some((m) => uses(m.items) || m.options.some((o) => uses(o.items))));
}

/** Itens e substituições de rascunhos que usam a medida caseira do alimento. */
export function draftMeasureUses(db: MockDb, foodId: string, measureId: string): { items: number; subs: number } {
  const uses = (r: Substitution) => r.foodId === foodId && r.measureId === measureId;
  const count = { items: 0, subs: 0 };
  for (const p of db.plans) {
    if (p.status !== "rascunho") continue;
    for (const i of p.meals.flatMap((m) => [...m.items, ...m.options.flatMap((o) => o.items)])) {
      if (uses(i)) count.items++;
      count.subs += i.substitutions.filter(uses).length;
    }
  }
  return count;
}

// ---------- alimentos e cálculo ----------

const foodsCache = new WeakMap<Food[], Map<string, Food>>();

/** Mapa id → alimento, memorizado pela referência de `db.foods`. */
export function foodsById(db: MockDb): Map<string, Food> {
  let map = foodsCache.get(db.foods);
  if (!map) {
    map = new Map(db.foods.map((f) => [f.id, f]));
    foodsCache.set(db.foods, map);
  }
  return map;
}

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

export function resolveItem(db: MockDb, item: Substitution): ResolvedItem {
  const food = foodsById(db).get(item.foodId);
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

function resolveItems(db: MockDb, items: PlanItem[]): ResolvedPlanItem[] {
  return items.map((i) => ({ ...resolveItem(db, i), substitutions: i.substitutions.map((s) => resolveItem(db, s)) }));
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

export function resolveMeal(db: MockDb, meal: Meal): ResolvedMeal {
  const items = resolveItems(db, meal.items);
  return {
    meal,
    items,
    options: meal.options.map((option, i) => {
      const oi = resolveItems(db, option.items);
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
export function resolveMeals(db: MockDb, meals: Meal[], options: { byTime?: boolean } = {}): ResolvedPlan {
  const ordered = options.byTime ? [...meals].sort((a, b) => a.time.localeCompare(b.time)) : meals;
  const resolved = ordered.map((m) => resolveMeal(db, m));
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

export function resolvePlan(db: MockDb, plan: Plan, options: { byTime?: boolean } = {}): ResolvedPlan {
  return resolveMeals(db, plan.meals, options);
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

/** Bloqueios e avisos antes de publicar. */
export function validateForPublish(db: MockDb, planId: string): { errors: string[]; warnings: string[] } {
  const plan = getPlan(db, planId);
  if (!plan) return { errors: ["Plano não encontrado."], warnings: [] };
  const errors: string[] = [];
  const warnings: string[] = [];
  if (plan.meals.length === 0) errors.push("O plano não tem refeições.");
  const resolved = resolvePlan(db, plan);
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

// ---------- check-ins e adesão ----------

export function checkInsOf(db: MockDb, patientId: string): CheckIn[] {
  return db.checkIns.filter((c) => c.patientId === patientId).sort((a, b) => b.at.localeCompare(a.at));
}

export function checkInsFor(db: MockDb, patientId: string, date: string): CheckIn[] {
  return db.checkIns.filter((c) => c.patientId === patientId && c.date === date).sort((a, b) => a.at.localeCompare(b.at));
}

export function lastCheckIn(db: MockDb, patientId: string): CheckIn | null {
  return checkInsOf(db, patientId)[0] ?? null;
}

/** Primeira publicação de um plano do paciente (ISO com hora), ou null se nunca publicou. */
export function firstPublishedAt(db: MockDb, patientId: string): string | null {
  let first: string | null = null;
  for (const p of db.plans) {
    if (p.patientId === patientId && p.publishedAt && (first === null || p.publishedAt < first)) first = p.publishedAt;
  }
  return first;
}

export type Adherence = {
  /** Primeiro dia contado: o início do período ou, se for depois, o dia da primeira publicação. */
  since: string;
  /** Dias contados, de `since` até hoje. */
  totalDays: number;
  daysWithCheckIn: number;
  /** Refeições previstas: as do plano vigente em cada dia desde a publicação (hoje, só as que já passaram). */
  expected: number;
  /** Refeições registradas no período. */
  checkIns: number;
  followed: number;
  partial: number;
  missed: number;
  /** Registro: registradas ÷ previstas (até 100%); null sem refeições previstas. */
  coverage: number | null;
  /** Seguidas: (segui + 0,5 × em parte) ÷ registradas; null sem registro. */
  followedPct: number | null;
};

/** Adesão nos últimos `days` dias (incluindo hoje), contando só a partir da primeira publicação. */
export function adherence(db: MockDb, patientId: string, days: number, now: Date = new Date()): Adherence {
  const today = toISODate(now);
  const from = addDays(today, -(days - 1));
  const firstAt = firstPublishedAt(db, patientId);
  const start = firstAt ? toISODate(firstAt) : null;
  const since = start && start > from ? start : from;
  const totalDays = daysBetween(since, today) + 1;

  let expected = 0;
  const current = firstAt ? planSummary(db, patientId).current : null;
  if (current && firstAt) {
    const times = current.meals.map((m) => m.time);
    const publishedHM = fmtTime(firstAt);
    const nowHM = fmtTime(now);
    for (let i = 0; i < totalDays; i++) {
      const date = addDays(since, i);
      expected += times.filter((t) => (date !== start || t >= publishedHM) && (date !== today || t <= nowHM)).length;
    }
  }

  const list = db.checkIns.filter((c) => c.patientId === patientId && c.date >= since && c.date <= today);
  const followed = list.filter((c) => c.status === "segui").length;
  const partial = list.filter((c) => c.status === "parcial").length;
  const missed = list.filter((c) => c.status === "nao").length;
  return {
    since,
    totalDays,
    daysWithCheckIn: new Set(list.map((c) => c.date)).size,
    expected,
    checkIns: list.length,
    followed,
    partial,
    missed,
    coverage: expected ? Math.min(100, (list.length / expected) * 100) : null,
    followedPct: list.length ? ((followed + 0.5 * partial) / list.length) * 100 : null,
  };
}

/** Observação mais recente nos últimos `days` dias (incluindo hoje), ou null. */
export function recentNote(db: MockDb, patientId: string, days: number, now: Date = new Date()): CheckIn | null {
  const from = addDays(toISODate(now), -(days - 1));
  return checkInsOf(db, patientId).find((c) => c.date >= from && c.note.trim() !== "") ?? null;
}

export type DayStatus = "ok" | "part" | "miss" | "empty" | "future" | "before";

/**
 * ok: tudo seguido; miss: nada seguido e algum "não segui"; part: demais com check-in.
 * before: dia sem registro antes da primeira publicação (neutro, não conta como "sem registro").
 */
export function dayStatus(db: MockDb, patientId: string, date: string, now: Date = new Date()): DayStatus {
  if (date > toISODate(now)) return "future";
  const list = checkInsFor(db, patientId, date);
  if (list.length === 0) {
    const firstAt = firstPublishedAt(db, patientId);
    return firstAt && date >= toISODate(firstAt) ? "empty" : "before";
  }
  if (list.every((c) => c.status === "segui")) return "ok";
  if (!list.some((c) => c.status === "segui") && list.some((c) => c.status === "nao")) return "miss";
  return "part";
}

export type AttentionReason = "sem-checkin" | "pouco-registro" | "adesao-baixa" | "nao-lido" | "convite-pendente" | "convite-expirado";

export type AttentionEntry = {
  patient: Patient;
  reason: AttentionReason;
  /** Dias sem check-in, % de registro, % de seguidas ou dias desde a publicação/convite. */
  value: number;
  /** Data de referência (último check-in, publicação ou convite). */
  since: string | null;
};

const REASON_ORDER: AttentionReason[] = ["sem-checkin", "pouco-registro", "adesao-baixa", "nao-lido", "convite-pendente", "convite-expirado"];

/** Quem precisa de atenção, um motivo por paciente, na ordem dos motivos. */
export function attentionList(db: MockDb, now: Date = new Date()): AttentionEntry[] {
  const out: AttentionEntry[] = [];
  for (const patient of db.patients) {
    if (!patient.active) continue;
    const { current } = planSummary(db, patient.id);
    const last = lastCheckIn(db, patient.id);
    if (current?.firstOpenedAt) {
      const ref = last?.at ?? current.firstOpenedAt;
      const days = daysSince(ref, now);
      if (days >= db.settings.inactivityDays) {
        out.push({ patient, reason: "sem-checkin", value: days, since: last?.at ?? null });
        continue;
      }
      const a = adherence(db, patient.id, 7, now);
      const firstAt = firstPublishedAt(db, patient.id);
      if (a.coverage !== null && a.coverage < 40 && firstAt && daysSince(firstAt, now) >= 3) {
        out.push({ patient, reason: "pouco-registro", value: a.coverage, since: null });
        continue;
      }
      if (a.followedPct !== null && a.followedPct < 50) {
        out.push({ patient, reason: "adesao-baixa", value: a.followedPct, since: null });
        continue;
      }
    }
    if (current && !current.firstOpenedAt && current.publishedAt && daysSince(current.publishedAt, now) > 2) {
      out.push({ patient, reason: "nao-lido", value: daysSince(current.publishedAt, now), since: current.publishedAt });
      continue;
    }
    const inv = patient.invite;
    if (inv?.status === "pendente") out.push({ patient, reason: "convite-pendente", value: daysSince(inv.sentAt, now), since: inv.sentAt });
    else if (inv?.status === "expirado") out.push({ patient, reason: "convite-expirado", value: daysSince(inv.sentAt, now), since: inv.sentAt });
  }
  return out.sort(
    (a, b) => REASON_ORDER.indexOf(a.reason) - REASON_ORDER.indexOf(b.reason) || b.value - a.value,
  );
}

export type ActivityEntry =
  | { kind: "checkin"; at: string; patient: Patient; checkIn: CheckIn }
  | { kind: "leitura"; at: string; patient: Patient; plan: Plan };

/** Check-ins e leituras de plano de hoje, mais recentes primeiro. */
export function todayActivity(db: MockDb, now: Date = new Date()): ActivityEntry[] {
  const today = toISODate(now);
  const out: ActivityEntry[] = [];
  for (const c of db.checkIns) {
    if (c.date !== today) continue;
    const patient = getPatient(db, c.patientId);
    if (patient) out.push({ kind: "checkin", at: c.at, patient, checkIn: c });
  }
  for (const plan of db.plans) {
    if (!plan.firstOpenedAt || toISODate(plan.firstOpenedAt) !== today) continue;
    const patient = getPatient(db, plan.patientId);
    if (patient) out.push({ kind: "leitura", at: plan.firstOpenedAt, patient, plan });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
