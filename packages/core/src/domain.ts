// Tipos de domínio, com os literais em português usados nas telas.
// Datas com hora em ISO (toISOString); datas sem hora em "AAAA-MM-DD".
// O banco usa enums em inglês; a tradução fica só nos mappers da API.
import type { AccessStatus } from "./access";
import type { ActivityEntry, Adherence, AttentionEntry, DayStatus } from "./adherence";
import type { PatientRow } from "./patient-list";
import type { PlanGoalStatus, PlanSummary } from "./plan";

export type NutrientKey = "kcal" | "proteinG" | "carbsG" | "fatG" | "fiberG";

/** Valores por 100 g. `null` = dado ausente (nunca vira zero). */
export type Nutrients = Record<NutrientKey, number | null>;

/** Medida caseira: rótulo + gramas por unidade (ex.: "colher de sopa" = 25 g). */
export type HouseholdMeasure = {
  id: string;
  label: string;
  plural: string;
  grams: number;
  /** Origem da conversão: tabela de referência (POF) ou criada pelo nutricionista. */
  source: "pof" | "nutricionista";
  /** false = conversão ainda não conferida (vira aviso ao publicar, não bloqueio). */
  reviewed: boolean;
};

export type FoodSource = "taco" | "proprio";

export type Food = {
  id: string;
  name: string;
  /** Nome amigável para o paciente ("pão francês"). */
  friendlyName?: string;
  /** Plural do nome amigável, usado com medidas do tipo "unidade" ("pães franceses"). */
  friendlyPlural?: string;
  source: FoodSource;
  tacoCode?: number;
  group: string | null;
  per100g: Nutrients;
  /** Quantidade de referência informada no cadastro (alimento próprio). */
  referenceGrams?: number;
  measures: HouseholdMeasure[];
  /** `pendente`: sem energia conhecida, fora da busca. */
  status: "ativo" | "pendente";
  createdAt?: string;
};

export type InviteStatus = "pendente" | "aceito" | "expirado" | "revogado";

export type Invite = {
  token: string;
  status: InviteStatus;
  channel: "email" | "link";
  sentAt: string;
  acceptedAt?: string;
  /** Validade do convite (30 dias). Os convites do mock não têm. */
  expiresAt?: string;
};

export type ConsentKind = "lgpd" | "tcle";

/** Consentimento aceito pelo paciente, com versão do termo e data. */
export type Consent = {
  kind: ConsentKind;
  version: string;
  acceptedAt: string;
};

export type Anamnesis = {
  objectives: string;
  routine: string;
  physicalActivity: string;
  preferences: string;
  aversions: string;
  restrictions: string;
  professionalNotes: string;
  updatedAt: string;
};

export type Assessment = {
  id: string;
  date: string;
  weightKg: number;
  heightM: number;
};

export type Sex = "F" | "M";

export type EnergyFormulaMethod = "mifflin" | "harris1984" | "harris1919";

/** Dados de entrada e resultados do cálculo por fórmula. */
export type GoalFormula = {
  method: EnergyFormulaMethod;
  assessmentId: string;
  assessmentDate: string;
  weightKg: number;
  heightM: number;
  ageYears: number;
  sex: Sex;
  activityFactor: number;
  adjustmentKcal: number;
  /** TMB. */
  bmrKcal: number;
  /** Gasto total (TMB × fator). */
  teeKcal: number;
  /** GET + ajuste. Se `kcal` ≠ `suggestedKcal`, a meta foi ajustada à mão. */
  suggestedKcal: number;
};

/** Campos da meta, sempre em gramas por dia. Macro `null` = não definido (não vira zero). */
export type GoalValues = {
  kcal: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
  /** Unidade em que os macros foram digitados. */
  macroInputMode: "g" | "gkg" | "pct";
  /** % das kcal de cada macro (1 casa, somam 100). Metas antigas não têm: a % vem dos gramas. */
  macroPct?: { proteinG: number; carbsG: number; fatG: number };
  /** Peso usado no g/kg. */
  referenceWeightKg: number | null;
  source: "manual" | "formula";
  formula?: GoalFormula;
};

/** Versão da meta do paciente. Cada "Salvar" cria uma nova; a mais recente é a atual. */
export type PatientGoal = GoalValues & {
  id: string;
  patientId: string;
  createdAt: string;
};

/** Cópia da meta guardada no plano (não é referência). */
export type PlanGoal = GoalValues & {
  createdAt: string;
  /** Versão da meta do paciente de onde veio a cópia. */
  inheritedFromGoalId: string | null;
  /** Editada dentro do plano (meta própria). */
  editedInPlan: boolean;
};

export type Patient = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  sex: Sex | null;
  objective: string;
  /** Atendimento remoto: o paciente aceita também o TCLE de telenutrição. */
  remoteCare: boolean;
  active: boolean;
  /** Oculta calorias e macros na área do paciente. */
  hideNumbers: boolean;
  createdAt: string;
  invite: Invite | null;
  consents: Consent[];
  anamnesis: Anamnesis | null;
  assessments: Assessment[];
  /** Histórico de metas em ordem de criação; a última é a atual. */
  goals: PatientGoal[];
};

/** Cópia dos dados do alimento no momento da publicação. */
export type FoodSnapshot = {
  name: string;
  friendlyName?: string;
  friendlyPlural?: string;
  source: FoodSource;
  per100g: Nutrients;
  measure?: HouseholdMeasure;
};

/** Substituição de um item: alternativa fora da soma. */
export type Substitution = {
  id: string;
  foodId: string;
  /** Número digitado: gramas, ou unidades da medida caseira quando `measureId` existe. */
  quantity: number;
  measureId: string | null;
  /** Gramas efetivos: quantity × gramas da medida, ou quantity quando sem medida. */
  grams: number;
  /** true = gramas ajustados à mão só neste item (não recalcula pela medida). */
  gramsOverride?: boolean;
  snapshot?: FoodSnapshot;
};

export type PlanItem = Substitution & {
  substitutions: Substitution[];
};

/**
 * Opção de refeição inteira (alternativa fora da soma do dia).
 * Sem rótulo gravado: com alternativas, `Meal.items` é a "Opção 1" e `options[i]` é a "Opção i+2".
 */
export type MealOption = {
  id: string;
  items: PlanItem[];
  notes: string;
};

/** Dieta do plano. `weekdays`: 0 = segunda … 6 = domingo. */
export type DietDay = { id: string; name: string; weekdays: number[] };

export type Meal = {
  id: string;
  /** Dieta da refeição; só em plano com duas ou mais dietas. */
  dayId?: string;
  name: string;
  /** "HH:MM". */
  time: string;
  /** Opção principal: a única que soma no total do dia. */
  items: PlanItem[];
  notes: string;
  options: MealOption[];
};

export type PlanStatus = "rascunho" | "publicado" | "arquivado";

export type Plan = {
  id: string;
  patientId: string;
  title: string;
  status: PlanStatus;
  goal: PlanGoal | null;
  /** Dietas por dia da semana; ausente quando o plano tem uma dieta só, que vale todos os dias. */
  days?: DietDay[];
  meals: Meal[];
  generalNotes: string;
  /** Orientação de suplementação em texto livre; ausente quando vazia. Nunca vai para outro paciente nem para modelo. */
  supplements?: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  archivedAt: string | null;
  /** Fim previsto do plano ("AAAA-MM-DD"): só avisa o paciente, não tira o plano do ar. */
  endsOn: string | null;
  firstOpenedAt: string | null;
  basedOn: { kind: "modelo" | "plano"; name: string } | null;
};

/** Textos do plano que mudam no publicado sem nova versão. */
export type PlanTextField = "generalNotes" | "supplements";

/** Modelo de plano inteiro ou de uma refeição. Sem dados de paciente. */
export type Template = {
  id: string;
  kind: "plano" | "refeicao";
  /** Modelo pronto do Nutrindo: todos usam, ninguém edita nem exclui. */
  builtIn: boolean;
  name: string;
  description: string;
  days?: DietDay[];
  meals: Meal[];
  generalNotes: string;
  createdAt: string;
};

export type CheckInStatus = "segui" | "parcial" | "nao";

export type CheckIn = {
  id: string;
  patientId: string;
  planId: string;
  mealId: string;
  mealName: string;
  /** "AAAA-MM-DD". */
  date: string;
  status: CheckInStatus;
  note: string;
  at: string;
};

export type Nutritionist = {
  name: string;
  email: string;
  phone: string;
  crnRegion: number;
  crnNumber: string;
};

export type Settings = {
  inactivityDays: number;
  showNumbersByDefault: boolean;
};

/** Área do app: a pessoa pode ter as duas (nutricionista e paciente). */
export type AppArea = "nutritionist" | "patient";

/** Dados do cadastro de paciente (formulário, importação e API). */
export type PatientData = {
  name: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  sex: Sex | null;
  objective: string;
  remoteCare: boolean;
};

// ---------- respostas da API (montadas pelos routers) ----------

/** Quem está logado: perfil, papel de nutricionista e vínculos como paciente. */
export type Viewer = {
  userId: string;
  email: string;
  profile: { fullName: string; phone: string | null; defaultArea: AppArea | null; onboarded: boolean } | null;
  nutritionist: Nutritionist | null;
  /** Vínculos como paciente, do aceito mais recente para o mais antigo. `inviteToken`: convite que ainda serve para completar o aceite. */
  patientLinks: {
    patientId: string;
    nutritionistName: string;
    active: boolean;
    accepted: boolean;
    missingConsents: ConsentKind[];
    inviteToken: string | null;
  }[];
  areas: AppArea[];
};

/** Plano sem o documento (listas e resumos). */
export type PlanHeader = Omit<Plan, "meals" | "generalNotes" | "supplements" | "days">;

/** Plano na aba Planos do paciente: sem o documento, com totais e a situação da meta. */
export type PlanListItem = PlanHeader & {
  /** Rascunho aberto por "Editar plano": o plano que ele edita. */
  editOf: string | null;
  revision: number;
  mealCount: number;
  /** Quantidade de dietas (1 = a mesma todos os dias). */
  dayCount: number;
  /** Energia do dia; com mais de uma dieta, a menor (`kcalMax` é a maior). */
  kcal: number;
  kcalMax: number;
  /** Falta energia em algum alimento que soma. */
  kcalPartial: boolean;
  goalStatus: PlanGoalStatus;
};

/** Como começa um rascunho novo: em branco, de um modelo de plano ou cópia de outro plano. */
export type PlanSource = { kind: "zero" } | { kind: "modelo"; templateId: string } | { kind: "plano"; planId: string };

/** Rascunho na lista de rascunhos do nutricionista (para aplicar um modelo de refeição). */
export type DraftListItem = {
  id: string;
  title: string;
  updatedAt: string;
  revision: number;
  mealCount: number;
  /** Dietas do rascunho; ausente quando ele tem uma só. */
  days?: Pick<DietDay, "id" | "name">[];
  patient: { id: string; name: string; active: boolean };
};

/** O que a página do paciente mostra no cabeçalho e no resumo. */
export type PatientOverview = {
  plans: PlanSummary<PlanHeader>;
  /** Refeições do plano vigente (sem itens), na ordem do plano; vazio sem plano vigente. */
  currentMeals: Pick<Meal, "id" | "name" | "time" | "dayId">[];
  /** Dietas do plano vigente; ausente quando ele tem uma dieta só. */
  currentDays?: DietDay[];
  /** Dias das duas últimas semanas (até hoje) sem dieta prevista: folga da dieta ou paciente sem plano no ar. */
  datesOff: string[];
  lastCheckIn: CheckIn | null;
  adherence7: Adherence;
  recentNote: CheckIn | null;
  access: AccessStatus;
};

export type InviteResult = {
  token: string;
  url: string;
  status: InviteStatus;
  expiresAt: string;
  emailSent: boolean;
};

/**
 * Prévia pública do convite: nada clínico. `nutritionist` traz o contato profissional que o TCLE exige.
 * Convite de paciente desativado aparece como "revogado".
 */
export type InvitePreview = {
  state: InviteStatus | "invalido";
  patientFirstName: string;
  nutritionist: Nutritionist;
  maskedEmail: string | null;
  remoteCare: boolean;
  /** O convite exige a conta com o e-mail cadastrado para o paciente. */
  emailRequired: boolean;
  /** Com sessão: a conta logada não pode aceitar (e-mail diferente ou vínculo de outra conta). */
  wrongAccount: boolean;
};

/** Área do paciente: plano vigente congelado e check-ins de hoje. */
export type PatientHome = {
  state: "sem-vinculo" | "bloqueado" | "ok";
  block?: { reason: "inativo" | "sem-aceite"; inviteToken: string | null };
  patientName: string;
  nutritionistName: string;
  /** Contato profissional, para marcar consulta; null se ele não informou. */
  nutritionistPhone: string | null;
  hideNumbers: boolean;
  plan: Plan | null;
  /** Sem plano no ar, mas já teve um. */
  hadPlan: boolean;
  checkInsToday: CheckIn[];
};

/** Progresso do paciente no mês do calendário. */
export type PatientProgress = {
  /** Adesão dos últimos 30 dias. */
  adherence30: Adherence;
  /** Grade do mês (semanas de segunda a domingo). */
  days: { date: string; status: DayStatus }[];
  /** Semana atual, de segunda a domingo. */
  week: { date: string; status: DayStatus }[];
  /** Check-ins da grade e da semana atual, do mais antigo para o mais recente. */
  checkIns: CheckIn[];
  /** Já registrou alguma refeição (em qualquer data). */
  hasCheckIns: boolean;
  /** Dias anteriores que ainda aceitam registro e as refeições do plano vigente que cada um aceita. */
  openDays: { date: string; mealIds: string[] }[];
};

/** Perfil na área do paciente. Sem vínculo liberado: dados da conta e o aceite do cadastro. */
export type PatientProfile = {
  patientId: string | null;
  name: string;
  email: string;
  hasPassword: boolean;
  consents: Consent[];
  nutritionist: Nutritionist | null;
};

/** Paciente como o Início mostra na lista de atenção. */
export type DashboardPatient = Pick<PatientRow, "id" | "name" | "phone" | "active" | "invite">;

/** Início do nutricionista: indicadores, atenção, rascunhos e atividade de hoje. */
export type Dashboard = {
  hasPatients: boolean;
  hasActive: boolean;
  stats: {
    active: number;
    newThisMonth: number;
    /** Seguidas (segui + meia em parte) ÷ registradas, somando os ativos; null sem check-in. */
    followedPct: number | null;
    /** Registradas ÷ previstas, somando os ativos; null sem refeição prevista. */
    coverage: number | null;
    drafts: number;
    /** Rascunhos de pacientes ainda sem plano publicado. */
    firstPlanDrafts: number;
    withoutCheckIn: number;
    inactivityDays: number;
  };
  attention: (AttentionEntry<DashboardPatient> & { adherence7: Adherence })[];
  /** Rascunhos de pacientes ativos, editados por último primeiro. */
  drafts: { id: string; title: string; updatedAt: string; patientName: string }[];
  today: ActivityEntry<{ id: string; name: string }, { id: string; patientId: string; firstOpenedAt: string | null }>[];
};
