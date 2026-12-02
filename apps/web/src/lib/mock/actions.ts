// Mutações do MockDb. Todas passam por updateDb (imutável, salva no localStorage e notifica).
import { toISODate } from "../format";
import { TERMS_VERSION } from "../terms";
import { buildExport } from "./export";
import { currentGoal, foodsById, freezeMeals, getPatient, getPlan, patientNeedsConsent, usableInviteToken, validateForPublish } from "./selectors";
import { getDb, newId, updateDb } from "./store";
import type {
  Anamnesis,
  CheckInStatus,
  ConsentKind,
  Food,
  GoalValues,
  HouseholdMeasure,
  Meal,
  MockDb,
  Nutritionist,
  Patient,
  Plan,
  PlanGoal,
  PlanItem,
  Settings,
  Substitution,
} from "./types";

const nowIso = () => new Date().toISOString();

function mapPatient(db: MockDb, id: string, fn: (p: Patient) => Patient): MockDb {
  return { ...db, patients: db.patients.map((p) => (p.id === id ? fn(p) : p)) };
}

function mapPlan(db: MockDb, id: string, fn: (p: Plan) => Plan): MockDb {
  return { ...db, plans: db.plans.map((p) => (p.id === id ? fn(p) : p)) };
}

/** Copia refeições com ids novos e sem snapshot (rascunhos e modelos usam os valores atuais). */
function cloneMeals(meals: Meal[], keepNotes = true): Meal[] {
  const sub = (s: Substitution): Substitution => {
    const { snapshot: _s, ...rest } = s;
    void _s;
    return { ...rest, id: newId("it") };
  };
  const item = (i: PlanItem): PlanItem => ({ ...sub(i), substitutions: i.substitutions.map(sub) });
  return meals.map((m) => ({
    ...m,
    id: newId("ml"),
    notes: keepNotes ? m.notes : "",
    items: m.items.map(item),
    options: m.options.map((o) => ({ ...o, id: newId("op"), notes: keepNotes ? o.notes : "", items: o.items.map(item) })),
  }));
}

/** Cópia da meta atual do paciente para um plano. */
function planGoalFrom(patient: Patient | null): PlanGoal | null {
  const g = patient ? currentGoal(patient) : null;
  if (!g) return null;
  const { id, patientId: _p, createdAt: _c, ...values } = g;
  void _p;
  void _c;
  return { ...values, createdAt: nowIso(), inheritedFromGoalId: id, editedInPlan: false };
}

// ---------- sessão ----------

export function signInNutritionist(email: string, password: string): { ok: true } | { ok: false; error: string } {
  const db = getDb();
  if (email.trim().toLowerCase() !== db.nutritionist.email.toLowerCase() || password.length < 8) {
    return { ok: false, error: "E-mail ou senha incorretos" };
  }
  updateDb((d) => ({ ...d, session: { role: "nutricionista" } }));
  return { ok: true };
}

/** Na demonstração, o cadastro troca os dados da nutricionista e mantém os pacientes de exemplo. */
export function signUpNutritionist(input: Nutritionist): void {
  updateDb((d) => ({ ...d, nutritionist: { ...input }, session: { role: "nutricionista" } }));
}

/** Atalho da demonstração: entra como a nutricionista sem senha. */
export function enterDemoAsNutritionist(): void {
  updateDb((d) => ({ ...d, session: { role: "nutricionista" } }));
}

export function signInPatient(patientId: string): void {
  updateDb((d) => ({ ...d, session: { role: "paciente", patientId } }));
}

export function signOut(): void {
  updateDb((d) => ({ ...d, session: null }));
}

/** Token do link mágico, ou null se o e-mail não for de um paciente ativo (a tela mostra a mesma mensagem). */
export function requestMagicLink(email: string): string | null {
  const e = email.trim().toLowerCase();
  const patient = getDb().patients.find((p) => p.active && p.email?.toLowerCase() === e);
  return patient ? `link-${patient.id}` : null;
}

/**
 * Valida o token do link mágico. Não entra na sessão: quem ainda deve o aceite (`needsConsent`) segue para
 * o convite e só entra ao aceitar; sem convite válido (`inviteToken` null), precisa pedir um convite.
 * Devolve null para token expirado ou desconhecido, paciente inativo e convite revogado ou expirado
 * sem ter sido aceito (quem já aceitou entra normalmente).
 */
export function resolveMagicToken(token: string): { patientId: string; needsConsent: boolean; inviteToken: string | null } | null {
  if (!token.startsWith("link-")) return null;
  const patient = getPatient(getDb(), token.slice("link-".length));
  if (!patient || !patient.active) return null;
  const invite = patient.invite;
  if (invite && !invite.acceptedAt && (invite.status === "revogado" || invite.status === "expirado")) return null;
  return { patientId: patient.id, needsConsent: patientNeedsConsent(patient), inviteToken: usableInviteToken(patient) };
}

// ---------- pacientes ----------

export type PatientData = {
  name: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  sex: Patient["sex"];
  objective: string;
  remoteCare: boolean;
};

function newInvite(channel: "email" | "link") {
  return { token: newId("convite"), status: "pendente" as const, channel, sentAt: nowIso() };
}

export function createPatient(input: PatientData, inviteMode: "email" | "link" | "nenhum"): string {
  const id = newId("p");
  updateDb((d) => ({
    ...d,
    patients: [
      ...d.patients,
      {
        id,
        ...input,
        active: true,
        hideNumbers: !d.settings.showNumbersByDefault,
        hasPassword: false,
        createdAt: nowIso(),
        invite: inviteMode === "nenhum" ? null : newInvite(inviteMode),
        consents: [],
        anamnesis: null,
        assessments: [],
        goals: [],
      },
    ],
  }));
  return id;
}

export function updatePatient(id: string, input: PatientData): void {
  updateDb((d) => mapPatient(d, id, (p) => ({ ...p, ...input })));
}

export function setPatientActive(id: string, active: boolean): void {
  updateDb((d) => mapPatient(d, id, (p) => ({ ...p, active })));
}

export function setHideNumbers(id: string, hide: boolean): void {
  updateDb((d) => mapPatient(d, id, (p) => ({ ...p, hideNumbers: hide })));
}

/** Importa as linhas válidas, sem enviar convite. Devolve quantos entraram. */
export function importPatients(rows: PatientData[]): number {
  for (const row of rows) createPatient(row, "nenhum");
  return rows.length;
}

// ---------- convites ----------

/** Gera um convite novo (o anterior deixa de valer). Devolve o token. */
export function sendInvite(patientId: string, channel: "email" | "link"): string {
  const invite = newInvite(channel);
  updateDb((d) => mapPatient(d, patientId, (p) => ({ ...p, invite })));
  return invite.token;
}

export function revokeInvite(patientId: string): void {
  updateDb((d) => mapPatient(d, patientId, (p) => (p.invite ? { ...p, invite: { ...p.invite, status: "revogado" } } : p)));
}

/**
 * Aceite do convite: registra os consentimentos (versão e data) e entra como paciente.
 * Também serve para completar consentimentos de um convite já aceito.
 * `email`: informado pelo paciente que não tinha e-mail no cadastro (para entrar depois).
 */
export function acceptInvite(
  token: string,
  options: { consents: ConsentKind[]; password?: boolean; email?: string },
): { ok: true; patientId: string } | { ok: false; error: string } {
  const patient = getDb().patients.find((p) => p.invite?.token === token);
  if (!patient || !patient.invite) return { ok: false, error: "Convite não encontrado" };
  if (patient.invite.status === "expirado" || patient.invite.status === "revogado") {
    return { ok: false, error: "Este convite não vale mais. Peça um novo a quem acompanha você." };
  }
  const at = nowIso();
  updateDb((d) => ({
    ...mapPatient(d, patient.id, (p) => ({
      ...p,
      email: p.email ?? options.email?.trim() ?? null,
      invite: p.invite ? { ...p.invite, status: "aceito", acceptedAt: p.invite.acceptedAt ?? at } : p.invite,
      consents: [
        ...p.consents.filter((c) => !options.consents.includes(c.kind)),
        ...options.consents.map((kind) => ({ kind, version: TERMS_VERSION, acceptedAt: at })),
      ],
      hasPassword: p.hasPassword || Boolean(options.password),
    })),
    session: { role: "paciente", patientId: patient.id },
  }));
  return { ok: true, patientId: patient.id };
}

export function setPatientPassword(patientId: string): void {
  updateDb((d) => mapPatient(d, patientId, (p) => ({ ...p, hasPassword: true })));
}

// ---------- clínico ----------

export function saveAnamnesis(patientId: string, data: Omit<Anamnesis, "updatedAt">): void {
  updateDb((d) => mapPatient(d, patientId, (p) => ({ ...p, anamnesis: { ...data, updatedAt: nowIso() } })));
}

export function addAssessment(patientId: string, data: { date: string; weightKg: number; heightM: number }): string {
  const id = newId("av");
  updateDb((d) => mapPatient(d, patientId, (p) => ({ ...p, assessments: [...p.assessments, { id, ...data }] })));
  return id;
}

/** Cria uma nova versão da meta do paciente (as anteriores ficam no histórico). */
export function savePatientGoal(patientId: string, values: GoalValues): string {
  const id = newId("goal");
  updateDb((d) =>
    mapPatient(d, patientId, (p) => ({ ...p, goals: [...p.goals, { ...values, id, patientId, createdAt: nowIso() }] })),
  );
  return id;
}

// ---------- planos ----------

export type PlanSource = { kind: "zero" } | { kind: "modelo"; templateId: string } | { kind: "plano"; planId: string };

/**
 * Cria um rascunho. Quantidades copiadas como estão (sem escala).
 * A meta é a cópia da meta atual do paciente de destino.
 */
export function createPlan(input: { patientId: string; source: PlanSource; title?: string }): string {
  const db = getDb();
  const patient = getPatient(db, input.patientId);
  const id = newId("pl");
  const at = nowIso();
  let meals: Meal[] = [];
  let generalNotes = "";
  let title = "Novo plano";
  let basedOn: Plan["basedOn"] = null;
  if (input.source.kind === "modelo") {
    const sourceId = input.source.templateId;
    const tpl = db.templates.find((t) => t.id === sourceId);
    if (tpl) {
      meals = cloneMeals(tpl.meals);
      generalNotes = tpl.generalNotes;
      title = tpl.name;
      basedOn = { kind: "modelo", name: tpl.name };
    }
  } else if (input.source.kind === "plano") {
    const src = getPlan(db, input.source.planId);
    if (src) {
      meals = cloneMeals(src.meals);
      generalNotes = src.generalNotes;
      title = src.title;
      const owner = getPatient(db, src.patientId);
      basedOn = { kind: "plano", name: owner && owner.id !== input.patientId ? `${src.title} (${owner.name})` : src.title };
    }
  }
  const plan: Plan = {
    id,
    patientId: input.patientId,
    title: input.title ?? title,
    status: "rascunho",
    goal: planGoalFrom(patient),
    meals,
    generalNotes,
    createdAt: at,
    updatedAt: at,
    publishedAt: null,
    archivedAt: null,
    firstOpenedAt: null,
    basedOn,
  };
  updateDb((d) => ({ ...d, plans: [...d.plans, plan] }));
  return id;
}

export function duplicatePlanToPatient(planId: string, targetPatientId: string): string {
  return createPlan({ patientId: targetPatientId, source: { kind: "plano", planId } });
}

/** Novo rascunho a partir de um plano do mesmo paciente. `goal: 'plano'` mantém a meta do plano de origem. */
export function createDraftFromPlan(planId: string, options: { goal?: "paciente" | "plano" } = {}): string {
  const src = getPlan(getDb(), planId);
  if (!src) return "";
  const id = createPlan({ patientId: src.patientId, source: { kind: "plano", planId } });
  if (options.goal === "plano") updateDb((d) => mapPlan(d, id, (p) => ({ ...p, goal: src.goal ? { ...src.goal } : null })));
  return id;
}

/** Edita um rascunho (planos publicados e arquivados não mudam). */
export function updatePlanDraft(planId: string, recipe: (plan: Plan) => Plan): void {
  updateDb((d) =>
    mapPlan(d, planId, (p) => (p.status === "rascunho" ? { ...recipe(p), updatedAt: nowIso() } : p)),
  );
}

export function deleteDraft(planId: string): void {
  updateDb((d) => ({ ...d, plans: d.plans.filter((p) => !(p.id === planId && p.status === "rascunho")) }));
}

/** Publica: congela os alimentos (snapshot) e arquiva o vigente anterior. */
export function publishPlan(planId: string): { ok: true } | { ok: false; errors: string[] } {
  const db = getDb();
  const plan = getPlan(db, planId);
  if (!plan || plan.status !== "rascunho") return { ok: false, errors: ["Só rascunhos podem ser publicados."] };
  const { errors } = validateForPublish(db, planId);
  if (errors.length) return { ok: false, errors };
  const at = nowIso();
  updateDb((d) => ({
    ...d,
    plans: d.plans.map((p) => {
      if (p.id === planId) {
        return { ...p, status: "publicado", meals: freezeMeals(foodsById(d), p.meals), publishedAt: at, updatedAt: at, firstOpenedAt: null };
      }
      if (p.patientId === plan.patientId && p.status === "publicado") return { ...p, status: "arquivado", archivedAt: at };
      return p;
    }),
  }));
  return { ok: true };
}

/** Registra a primeira abertura da versão publicada pelo paciente. */
export function markPlanRead(planId: string): void {
  const plan = getPlan(getDb(), planId);
  if (!plan || plan.status !== "publicado" || plan.firstOpenedAt) return;
  updateDb((d) => mapPlan(d, planId, (p) => ({ ...p, firstOpenedAt: nowIso() })));
}

/** "Atualizar para a meta atual": copia a meta atual do paciente para o rascunho. */
export function syncPlanGoal(planId: string): void {
  const db = getDb();
  const plan = getPlan(db, planId);
  if (!plan) return;
  const goal = planGoalFrom(getPatient(db, plan.patientId));
  updatePlanDraft(planId, (p) => ({ ...p, goal }));
}

/** Meta própria do plano (não altera a meta do paciente). `null` remove a meta. */
export function setPlanGoal(planId: string, values: GoalValues | null): void {
  updatePlanDraft(planId, (p) => ({
    ...p,
    goal: values
      ? { ...values, createdAt: nowIso(), inheritedFromGoalId: p.goal?.inheritedFromGoalId ?? null, editedInPlan: true }
      : null,
  }));
}

// ---------- edição estrutural de refeições e itens (rascunho) ----------

function move<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(index, 1);
  next.splice(to, 0, x);
  return next;
}

function mapMeal(planId: string, mealId: string, fn: (m: Meal) => Meal): void {
  updatePlanDraft(planId, (p) => ({ ...p, meals: p.meals.map((m) => (m.id === mealId ? fn(m) : m)) }));
}

/** Aplica `fn` à lista de itens da opção principal (optionId null) ou de uma opção. */
function mapItems(planId: string, mealId: string, optionId: string | null, fn: (items: PlanItem[]) => PlanItem[]): void {
  mapMeal(planId, mealId, (m) =>
    optionId ? { ...m, options: m.options.map((o) => (o.id === optionId ? { ...o, items: fn(o.items) } : o)) } : { ...m, items: fn(m.items) },
  );
}

export function moveMeal(planId: string, mealId: string, delta: -1 | 1): void {
  updatePlanDraft(planId, (p) => ({ ...p, meals: move(p.meals, p.meals.findIndex((m) => m.id === mealId), delta) }));
}

export function duplicateMeal(planId: string, mealId: string): void {
  updatePlanDraft(planId, (p) => {
    const i = p.meals.findIndex((m) => m.id === mealId);
    if (i < 0) return p;
    const [copy] = cloneMeals([p.meals[i]]);
    const meals = [...p.meals];
    meals.splice(i + 1, 0, { ...copy, name: `${copy.name} (cópia)` });
    return { ...p, meals };
  });
}

export function moveItem(planId: string, mealId: string, itemId: string, delta: -1 | 1, optionId: string | null = null): void {
  mapItems(planId, mealId, optionId, (items) => move(items, items.findIndex((i) => i.id === itemId), delta));
}

export function duplicateItem(planId: string, mealId: string, itemId: string, optionId: string | null = null): void {
  mapItems(planId, mealId, optionId, (items) => {
    const i = items.findIndex((x) => x.id === itemId);
    if (i < 0) return items;
    const src = items[i];
    const copy: PlanItem = { ...src, id: newId("it"), substitutions: src.substitutions.map((s) => ({ ...s, id: newId("it") })) };
    const next = [...items];
    next.splice(i + 1, 0, copy);
    return next;
  });
}

/** "Duplicar a Opção 1": cria uma opção alternativa com a cópia dos itens principais. */
export function duplicateMealOption(planId: string, mealId: string): void {
  mapMeal(planId, mealId, (m) => {
    const [copy] = cloneMeals([{ ...m, options: [] }]);
    return { ...m, options: [...m.options, { id: newId("op"), items: copy.items, notes: m.notes }] };
  });
}

/** "Tornar principal": troca os itens e a orientação da opção com os da opção principal. */
export function promoteMealOption(planId: string, mealId: string, optionId: string): void {
  mapMeal(planId, mealId, (m) => {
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

// ---------- modelos ----------

export type SaveTemplateOptions = { name: string; description?: string; includeGuidance: boolean };

export function saveTemplateFromPlan(planId: string, options: SaveTemplateOptions): string {
  const plan = getPlan(getDb(), planId);
  if (!plan) return "";
  const id = newId("tpl");
  updateDb((d) => ({
    ...d,
    templates: [
      ...d.templates,
      {
        id,
        kind: "plano",
        name: options.name.trim(),
        description: options.description?.trim() ?? "",
        meals: cloneMeals(plan.meals, options.includeGuidance),
        generalNotes: options.includeGuidance ? plan.generalNotes : "",
        createdAt: nowIso(),
      },
    ],
  }));
  return id;
}

export function saveTemplateFromMeal(planId: string, mealId: string, options: SaveTemplateOptions): string {
  const meal = getPlan(getDb(), planId)?.meals.find((m) => m.id === mealId);
  if (!meal) return "";
  const id = newId("tpl");
  updateDb((d) => ({
    ...d,
    templates: [
      ...d.templates,
      {
        id,
        kind: "refeicao",
        name: options.name.trim(),
        description: options.description?.trim() ?? "",
        meals: cloneMeals([meal], options.includeGuidance),
        generalNotes: "",
        createdAt: nowIso(),
      },
    ],
  }));
  return id;
}

export function renameTemplate(id: string, name: string): void {
  updateDb((d) => ({ ...d, templates: d.templates.map((t) => (t.id === id ? { ...t, name: name.trim() } : t)) }));
}

export function updateTemplateDescription(id: string, description: string): void {
  updateDb((d) => ({ ...d, templates: d.templates.map((t) => (t.id === id ? { ...t, description: description.trim() } : t)) }));
}

export function deleteTemplate(id: string): void {
  updateDb((d) => ({ ...d, templates: d.templates.filter((t) => t.id !== id) }));
}

/** Soma as refeições do modelo ao fim do rascunho (não sobrescreve as existentes). */
export function applyMealTemplateToPlan(planId: string, templateId: string): void {
  const tpl = getDb().templates.find((t) => t.id === templateId);
  if (!tpl) return;
  updatePlanDraft(planId, (p) => ({ ...p, meals: [...p.meals, ...cloneMeals(tpl.meals)] }));
}

// ---------- alimentos ----------

/** `id` só na edição de alimento próprio, para manter a medida usada nos planos. */
export type MeasureInput = { id?: string; label: string; plural: string; grams: number };

/** Valores informados na quantidade de referência (convertidos para 100 g ao salvar). */
export type OwnFoodInput = {
  name: string;
  group: string | null;
  referenceGrams: number;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
  measures?: MeasureInput[];
};

function toPer100(input: OwnFoodInput): Food["per100g"] {
  const f = 100 / input.referenceGrams;
  const s = (v: number | null) => (v == null ? null : v * f);
  return { kcal: s(input.kcal), proteinG: s(input.proteinG), carbsG: s(input.carbsG), fatG: s(input.fatG), fiberG: s(input.fiberG) };
}

function toMeasure(m: MeasureInput): HouseholdMeasure {
  return { id: newId("m"), label: m.label.trim(), plural: m.plural.trim() || m.label.trim(), grams: m.grams, source: "nutricionista", reviewed: true };
}

export function createOwnFood(input: OwnFoodInput): string {
  const id = newId("own");
  const food: Food = {
    id,
    name: input.name.trim(),
    source: "proprio",
    group: input.group,
    per100g: toPer100(input),
    referenceGrams: input.referenceGrams,
    measures: (input.measures ?? []).map(toMeasure),
    status: "ativo",
    createdAt: nowIso(),
  };
  updateDb((d) => ({ ...d, foods: [...d.foods, food] }));
  return id;
}

/**
 * Atualiza um alimento próprio. Com `measures`: as que têm `id` existente são atualizadas (mesmo id),
 * as sem `id` são criadas e as que saíram da lista são removidas. Itens de rascunho com uma medida
 * removida passam para gramas, mantendo os gramas atuais (como em `removeHouseholdMeasure`).
 */
export function updateOwnFood(id: string, input: OwnFoodInput): void {
  const food = getDb().foods.find((f) => f.id === id && f.source === "proprio");
  if (!food) return;
  const measures = input.measures
    ? input.measures.map((m): HouseholdMeasure => {
        const old = m.id ? food.measures.find((x) => x.id === m.id) : undefined;
        if (!old) return toMeasure(m);
        return { ...old, label: m.label.trim(), plural: m.plural.trim() || m.label.trim(), grams: m.grams, reviewed: true };
      })
    : food.measures;
  const changed = measures.filter((m) => food.measures.some((old) => old.id === m.id && old.grams !== m.grams));
  const removed = new Set(food.measures.filter((old) => !measures.some((m) => m.id === old.id)).map((m) => m.id));
  updateDb((d) => ({
    ...d,
    foods: d.foods.map((f) =>
      f.id === id
        ? { ...f, name: input.name.trim(), group: input.group, per100g: toPer100(input), referenceGrams: input.referenceGrams, measures }
        : f,
    ),
    plans: mapDraftRows(
      changed.reduce((plans, m) => recalcDraftGrams(plans, id, m.id, m.grams), d.plans),
      (r) => (r.foodId === id && r.measureId && removed.has(r.measureId) ? { ...r, measureId: null, quantity: r.grams, gramsOverride: false } : r),
    ),
  }));
}

/** Remove um alimento próprio. Planos publicados guardam o snapshot; rascunhos ficam com o item sem dados. */
export function deleteOwnFood(id: string): void {
  updateDb((d) => ({ ...d, foods: d.foods.filter((f) => !(f.id === id && f.source === "proprio")) }));
}

export function addHouseholdMeasure(foodId: string, m: MeasureInput): string {
  const measure = toMeasure(m);
  updateDb((d) => ({ ...d, foods: d.foods.map((f) => (f.id === foodId ? { ...f, measures: [...f.measures, measure] } : f)) }));
  return measure.id;
}

/**
 * Remove a medida. Itens e substituições de rascunho que a usavam passam para gramas,
 * mantendo os gramas atuais (planos publicados guardam o snapshot). Devolve a função que desfaz.
 */
export function removeHouseholdMeasure(foodId: string, measureId: string): () => void {
  const food = getDb().foods.find((f) => f.id === foodId);
  const index = food?.measures.findIndex((m) => m.id === measureId) ?? -1;
  if (!food || index < 0) return () => {};
  const measure = food.measures[index];
  const uses = (r: Substitution) => r.foodId === foodId && r.measureId === measureId;
  // Linhas convertidas, com os valores de antes, para o "Desfazer".
  const before = new Map<string, Pick<Substitution, "quantity" | "measureId" | "grams" | "gramsOverride">>();
  updateDb((d) => ({
    ...d,
    foods: d.foods.map((f) => (f.id === foodId ? { ...f, measures: f.measures.filter((m) => m.id !== measureId) } : f)),
    plans: mapDraftRows(d.plans, (r) => {
      if (!uses(r)) return r;
      before.set(r.id, { quantity: r.quantity, measureId: r.measureId, grams: r.grams, gramsOverride: r.gramsOverride });
      return { ...r, measureId: null, quantity: r.grams, gramsOverride: false };
    }),
  }));
  return () =>
    updateDb((d) => ({
      ...d,
      foods: d.foods.map((f) => {
        if (f.id !== foodId || f.measures.some((m) => m.id === measureId)) return f;
        const measures = [...f.measures];
        measures.splice(Math.min(index, measures.length), 0, measure);
        return { ...f, measures };
      }),
      plans: mapDraftRows(d.plans, (r) => {
        const old = before.get(r.id);
        return old && r.foodId === foodId ? { ...r, ...old } : r;
      }),
    }));
}

/** Edita nome, plural e gramas da medida (marca como conferida) e recalcula os rascunhos que a usam. */
export function updateHouseholdMeasure(foodId: string, measureId: string, m: MeasureInput): void {
  const label = m.label.trim();
  updateDb((d) => ({
    ...d,
    foods: d.foods.map((f) =>
      f.id === foodId
        ? {
            ...f,
            measures: f.measures.map((x) =>
              x.id === measureId ? { ...x, label, plural: m.plural.trim() || label, grams: m.grams, reviewed: true } : x,
            ),
          }
        : f,
    ),
    plans: recalcDraftGrams(d.plans, foodId, measureId, m.grams),
  }));
}

/**
 * Confirma ou corrige os gramas de uma medida (marca como conferida) e
 * recalcula os itens dos rascunhos que usam a medida, exceto os com gramas ajustados à mão.
 */
export function reviewHouseholdMeasure(foodId: string, measureId: string, grams: number): void {
  updateDb((d) => ({
    ...d,
    foods: d.foods.map((f) =>
      f.id === foodId ? { ...f, measures: f.measures.map((m) => (m.id === measureId ? { ...m, grams, reviewed: true } : m)) } : f,
    ),
    plans: recalcDraftGrams(d.plans, foodId, measureId, grams),
  }));
}

/** Gramas de um item em medida caseira: inteiro, ou 1 casa abaixo de 10 g (mantém a quantidade válida). */
function roundItemGrams(g: number): number {
  return g < 10 ? Math.round(g * 10) / 10 : Math.round(g);
}

/** Recalcula os gramas dos itens de rascunho que usam a medida, exceto os com gramas ajustados à mão. */
function recalcDraftGrams(plans: Plan[], foodId: string, measureId: string, grams: number): Plan[] {
  return mapDraftRows(plans, (i) =>
    i.measureId === measureId && i.foodId === foodId && !i.gramsOverride ? { ...i, grams: roundItemGrams(i.quantity * grams) } : i,
  );
}

/** Aplica `fix` a cada item e substituição dos rascunhos (Opção 1 e demais opções). */
function mapDraftRows(plans: Plan[], fix: (row: Substitution) => Substitution): Plan[] {
  const fixItem = (i: PlanItem): PlanItem => ({ ...i, ...fix(i), substitutions: i.substitutions.map(fix) });
  return plans.map((p) =>
    p.status === "rascunho"
      ? {
          ...p,
          meals: p.meals.map((m) => ({
            ...m,
            items: m.items.map(fixItem),
            options: m.options.map((o) => ({ ...o, items: o.items.map(fixItem) })),
          })),
        }
      : p,
  );
}

// ---------- check-in ----------

/** Cria ou altera o check-in da refeição no dia. Devolve o id. */
export function upsertCheckIn(input: { patientId: string; planId: string; mealId: string; date?: string; status: CheckInStatus }): string {
  const db = getDb();
  const date = input.date ?? toISODate();
  const existing = db.checkIns.find((c) => c.patientId === input.patientId && c.date === date && c.mealId === input.mealId);
  const at = nowIso();
  if (existing) {
    updateDb((d) => ({ ...d, checkIns: d.checkIns.map((c) => (c.id === existing.id ? { ...c, status: input.status, at } : c)) }));
    return existing.id;
  }
  const meal = getPlan(db, input.planId)?.meals.find((m) => m.id === input.mealId);
  const id = newId("ck");
  updateDb((d) => ({
    ...d,
    checkIns: [
      ...d.checkIns,
      { id, patientId: input.patientId, planId: input.planId, mealId: input.mealId, mealName: meal?.name ?? "", date, status: input.status, note: "", at },
    ],
  }));
  return id;
}

export function setCheckInNote(checkInId: string, note: string): void {
  updateDb((d) => ({ ...d, checkIns: d.checkIns.map((c) => (c.id === checkInId ? { ...c, note: note.slice(0, 280) } : c)) }));
}

// ---------- configurações ----------

export function updateNutritionist(input: Nutritionist): void {
  updateDb((d) => ({ ...d, nutritionist: { ...input } }));
}

export function updateSettings(input: Settings): void {
  updateDb((d) => ({ ...d, settings: { ...input } }));
}

/** Monta o arquivo da exportação completa e registra a exportação. */
export function exportAllData(): { filename: string; json: string } {
  const at = new Date();
  const result = buildExport(getDb(), at);
  updateDb((d) => ({ ...d, exports: [at.toISOString(), ...d.exports] }));
  return result;
}
