import type { DraftContent, GoalFormula, GoalValues, Plan, PlanContent, PlanGoal, PlanId, PlanTextField } from "@nutrindo/core";
import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

/** Nutrientes complementares, por 100 g. Chave ausente = sem dado. */
export type FoodNutrients = Partial<{
  moisturePct: number;
  energyKj: number;
  cholesterolMg: number;
  ashG: number;
  calciumMg: number;
  magnesiumMg: number;
  manganeseMg: number;
  phosphorusMg: number;
  ironMg: number;
  potassiumMg: number;
  copperMg: number;
  zincMg: number;
  retinolMcg: number;
  reMcg: number;
  raeMcg: number;
  thiamineMg: number;
  riboflavinMg: number;
  pyridoxineMg: number;
  niacinMg: number;
  vitaminCMg: number;
}>;

export const foodSource = pgEnum("food_source", ["taco", "nutritionist", "patient", "ai"]);
export const foodStatus = pgEnum("food_status", ["approved", "pending", "rejected"]);
export const sex = pgEnum("sex", ["F", "M"]);
export const inviteChannel = pgEnum("invite_channel", ["email", "link"]);
/** "Expirado" não é guardado: vem de `expires_at`. */
export const inviteStatus = pgEnum("invite_status", ["pending", "accepted", "revoked"]);
export const consentKind = pgEnum("consent_kind", ["lgpd", "tcle"]);
export const goalSource = pgEnum("goal_source", ["manual", "formula"]);
export const planStatus = pgEnum("plan_status", ["draft", "published", "archived"]);
export const checkinStatus = pgEnum("checkin_status", ["followed", "partial", "missed"]);
export const templateKind = pgEnum("template_kind", ["plan", "meal"]);
export const measureSource = pgEnum("measure_source", ["pof", "nutritionist"]);
export const appArea = pgEnum("app_area", ["nutritionist", "patient"]);
export const subscriptionStatus = pgEnum("subscription_status", ["pending", "active", "canceled"]);
export const planChangeStatus = pgEnum("plan_change_status", ["pending", "applied", "canceled"]);
export const planChangeMethod = pgEnum("plan_change_method", ["card", "pix"]);
export const carePackageKind = pgEnum("care_package_kind", ["single", "package"]);
export const carePaymentKind = pgEnum("care_payment_kind", ["payment", "refund"]);
export const carePaymentMethod = pgEnum("care_payment_method", ["pix", "cash", "card", "transfer", "other"]);
export const careSessionOutcome = pgEnum("care_session_outcome", ["done", "missed"]);
export const pixKeyType = pgEnum("pix_key_type", ["random", "cpf", "cnpj", "phone", "email"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/*
 * RLS ligado em todas as tabelas: sem policies, a Data API do Supabase (chave pública)
 * não enxerga nada. O acesso passa pela nossa API (tRPC), que conecta com o role
 * do banco e aplica as regras de autorização no código.
 */

/** Perfil 1:1 com auth.users do Supabase. */
export const profiles = pgTable("profiles", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  phone: text("phone"),
  /** Área escolhida no cadastro; nulo até escolher. */
  defaultArea: appArea("default_area"),
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}).enableRLS();

/**
 * Alimentos. Valores nutricionais sempre por 100 g (padrão TACO).
 * Alimentos da TACO entram como source = 'taco' e status = 'approved';
 * alimentos novos entram como 'pending' até o nutri aprovar.
 */
export const foods = pgTable(
  "foods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    category: text("category"),
    source: foodSource("source").notNull(),
    status: foodStatus("status").notNull().default("pending"),
    /** Código original na TACO, quando aplicável. */
    tacoCode: text("taco_code").unique(),

    energyKcal: numeric("energy_kcal", { precision: 8, scale: 2, mode: "number" }),
    proteinG: numeric("protein_g", { precision: 8, scale: 2, mode: "number" }),
    carbsG: numeric("carbs_g", { precision: 8, scale: 2, mode: "number" }),
    fatG: numeric("fat_g", { precision: 8, scale: 2, mode: "number" }),
    fiberG: numeric("fiber_g", { precision: 8, scale: 2, mode: "number" }),
    sodiumMg: numeric("sodium_mg", { precision: 9, scale: 2, mode: "number" }),
    /** Demais nutrientes (minerais, vitaminas, colesterol...), por 100 g. */
    nutrients: jsonb("nutrients").$type<FoodNutrients>().notNull().default({}),
    /** Nome do dia a dia ("ovo cozido") e plural, usados no texto do plano. */
    friendlyName: text("friendly_name"),
    friendlyPlural: text("friendly_plural"),
    /** Porção de referência em gramas, quando o alimento tem. */
    referenceGrams: numeric("reference_grams", { precision: 7, scale: 2, mode: "number" }),
    /** Dono do alimento próprio; nulo = catálogo comum (TACO). */
    ownerId: uuid("owner_id").references(() => nutritionists.userId, { onDelete: "cascade" }),
    /** Exclusão lógica de alimento próprio: rascunhos que o usam mostram "alimento removido". */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("foods_name_idx").on(sql`lower(${t.name})`)],
).enableRLS();

/** Nutricionista: existe linha aqui = a pessoa tem a área de nutricionista. Inclui as configurações. */
export const nutritionists = pgTable("nutritionists", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  crnRegion: smallint("crn_region"),
  crnNumber: text("crn_number"),
  contactPhone: text("contact_phone"),
  inactivityDays: smallint("inactivity_days").notNull().default(3),
  showNumbersByDefault: boolean("show_numbers_by_default").notNull().default(true),
  /** Origem do cadastro (UTMs do anúncio, normalizadas), gravada no onboarding. Nula: sem UTM (direto) ou conta anterior. */
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  utmContent: text("utm_content"),
  /** Quando o navegador guardou a origem (o clique no anúncio). */
  utmCapturedAt: timestamp("utm_captured_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}).enableRLS();

/** Paciente de um nutricionista. `user_id` fica nulo até o aceite do convite. */
export const patients = pgTable(
  "patients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nutritionistId: uuid("nutritionist_id")
      .notNull()
      .references(() => nutritionists.userId, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => profiles.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    /** Sempre em minúsculas (normalizado pelo zod). */
    email: text("email"),
    phone: text("phone"),
    birthDate: date("birth_date"),
    sex: sex("sex"),
    objective: text("objective").notNull().default(""),
    remoteCare: boolean("remote_care").notNull().default(false),
    active: boolean("active").notNull().default(true),
    /** Nulo = segue a configuração do nutricionista. */
    hideNumbers: boolean("hide_numbers"),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("patients_nutritionist_active_name_idx").on(t.nutritionistId, t.active, t.name),
    uniqueIndex("patients_nutritionist_email_key")
      .on(t.nutritionistId, t.email)
      .where(sql`${t.email} is not null`),
    index("patients_user_id_idx").on(t.userId),
  ],
).enableRLS();

/** Convite de acesso do paciente. Um pendente por paciente. */
export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    nutritionistId: uuid("nutritionist_id")
      .notNull()
      .references(() => nutritionists.userId, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    channel: inviteChannel("channel").notNull(),
    status: inviteStatus("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: uuid("accepted_by").references(() => profiles.id, { onDelete: "set null" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("invites_patient_pending_key")
      .on(t.patientId)
      .where(sql`${t.status} = 'pending'`),
    // Convite mais recente de cada paciente (viewer em toda requisição, lista e Início).
    index("invites_patient_created_idx").on(t.patientId, t.createdAt.desc()),
  ],
).enableRLS();

/** Aceites de termos. `patient_id` nulo = aceite LGPD do cadastro; preenchido = aceite do vínculo. Só insere. */
export const consents = pgTable(
  "consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    patientId: uuid("patient_id").references(() => patients.id, { onDelete: "cascade" }),
    kind: consentKind("kind").notNull(),
    termsVersion: text("terms_version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("consents_user_kind_idx").on(t.userId, t.kind),
    index("consents_patient_kind_idx").on(t.patientId, t.kind),
    // Um aceite vigente por termo: do vínculo e do cadastro (sem paciente).
    uniqueIndex("consents_link_active_key")
      .on(t.userId, t.patientId, t.kind)
      .where(sql`${t.patientId} is not null and ${t.revokedAt} is null`),
    uniqueIndex("consents_signup_active_key")
      .on(t.userId, t.kind)
      .where(sql`${t.patientId} is null and ${t.revokedAt} is null`),
  ],
).enableRLS();

/** Anamnese, 1:1 com o paciente. */
export const anamneses = pgTable("anamneses", {
  patientId: uuid("patient_id")
    .primaryKey()
    .references(() => patients.id, { onDelete: "cascade" }),
  objectives: text("objectives").notNull().default(""),
  routine: text("routine").notNull().default(""),
  physicalActivity: text("physical_activity").notNull().default(""),
  preferences: text("preferences").notNull().default(""),
  aversions: text("aversions").notNull().default(""),
  restrictions: text("restrictions").notNull().default(""),
  professionalNotes: text("professional_notes").notNull().default(""),
  updatedBy: uuid("updated_by").references(() => profiles.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
}).enableRLS();

/** Avaliações antropométricas. */
export const assessments = pgTable(
  "assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    weightKg: numeric("weight_kg", { precision: 5, scale: 2, mode: "number" }).notNull(),
    heightM: numeric("height_m", { precision: 3, scale: 2, mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("assessments_patient_date_idx").on(t.patientId, t.date)],
).enableRLS();

/** Versões da meta do paciente. Só insere: a atual é a mais recente. */
export const patientGoals = pgTable(
  "patient_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    kcal: numeric("kcal", { precision: 6, scale: 1, mode: "number" }).notNull(),
    proteinG: numeric("protein_g", { precision: 6, scale: 1, mode: "number" }),
    carbsG: numeric("carbs_g", { precision: 6, scale: 1, mode: "number" }),
    fatG: numeric("fat_g", { precision: 6, scale: 1, mode: "number" }),
    fiberG: numeric("fiber_g", { precision: 6, scale: 1, mode: "number" }),
    macroInputMode: text("macro_input_mode").$type<GoalValues["macroInputMode"]>().notNull().default("g"),
    macroPct: jsonb("macro_pct").$type<NonNullable<GoalValues["macroPct"]>>(),
    referenceWeightKg: numeric("reference_weight_kg", { precision: 5, scale: 2, mode: "number" }),
    source: goalSource("source").notNull(),
    formula: jsonb("formula").$type<GoalFormula>(),
    createdAt: createdAt(),
  },
  (t) => [index("patient_goals_patient_created_idx").on(t.patientId, t.createdAt)],
).enableRLS();

/** Medidas caseiras. `owner_id` nulo = medida de referência, visível a todos. */
export const householdMeasures = pgTable(
  "household_measures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    foodId: uuid("food_id")
      .notNull()
      .references(() => foods.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id").references(() => nutritionists.userId, { onDelete: "cascade" }),
    label: text("label").notNull(),
    plural: text("plural").notNull(),
    grams: numeric("grams", { precision: 7, scale: 2, mode: "number" }).notNull(),
    source: measureSource("source").notNull(),
    reviewed: boolean("reviewed").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("household_measures_food_idx").on(t.foodId)],
).enableRLS();

/**
 * Planos alimentares. Cada publicação é uma linha nova; o histórico são as linhas `archived`.
 * `content` é o documento (schema zod no core); a versão publicada é congelada (trigger em app_private).
 */
export const plans = pgTable(
  "plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    nutritionistId: uuid("nutritionist_id")
      .notNull()
      .references(() => nutritionists.userId, { onDelete: "cascade" }),
    title: text("title").notNull(),
    status: planStatus("status").notNull().default("draft"),
    goal: jsonb("goal").$type<PlanGoal>(),
    content: jsonb("content").$type<PlanContent>().notNull(),
    /**
     * Origem do rascunho. `planId` (cópia de plano) nunca vai para o paciente; o nome do paciente de origem não é gravado.
     * `edit`: aberto por "Editar plano". `stale`: textos que mudaram no plano de origem depois da cópia e que o
     * rascunho não recebeu, porque já tinha texto próprio.
     */
    basedOn: jsonb("based_on").$type<NonNullable<Plan["basedOn"]> & { planId?: string; edit?: true; stale?: PlanTextField[] }>(),
    /** Trava otimista do autosave. */
    revision: integer("revision").notNull().default(0),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Fim previsto do plano: só avisa o paciente. Muda também no publicado (trigger em app_private). */
    endsOn: date("ends_on"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("plans_patient_published_key")
      .on(t.patientId)
      .where(sql`${t.status} = 'published'`),
    index("plans_patient_status_idx").on(t.patientId, t.status),
    // Rascunhos, alimentos recentes e uso de alimento, por nutricionista.
    index("plans_nutritionist_status_updated_idx").on(t.nutritionistId, t.status, t.updatedAt.desc()),
  ],
).enableRLS();

/** Confirmação de leitura do plano pelo paciente. */
export const planReads = pgTable(
  "plan_reads",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    firstOpenedAt: timestamp("first_opened_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.planId, t.patientId] })],
).enableRLS();

/**
 * Modelos de plano inteiro ou de refeição. Sem dados de paciente.
 * Sem dono (`nutritionist_id` nulo) = modelo pronto do Nutrindo, visível a todos (seed/default-templates.ts).
 */
export const templates = pgTable(
  "templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nutritionistId: uuid("nutritionist_id").references(() => nutritionists.userId, { onDelete: "cascade" }),
    kind: templateKind("kind").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    content: jsonb("content").$type<DraftContent>().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("templates_nutritionist_kind_name_idx").on(t.nutritionistId, t.kind, t.name)],
).enableRLS();

/** Check-in de refeição. Um por paciente, dia e refeição (upsert). */
export const checkIns = pgTable(
  "check_ins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    mealId: text("meal_id").notNull(),
    mealName: text("meal_name").notNull(),
    /** Dia em São Paulo. */
    date: date("date").notNull(),
    status: checkinStatus("status").notNull(),
    note: varchar("note", { length: 280 }).notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("check_ins_patient_date_meal_key").on(t.patientId, t.date, t.mealId),
    index("check_ins_patient_date_idx").on(t.patientId, t.date),
    // Último check-in de cada paciente (lista e Início).
    index("check_ins_patient_updated_idx").on(t.patientId, t.updatedAt.desc()),
    // Cascata ao excluir rascunho.
    index("check_ins_plan_idx").on(t.planId),
  ],
).enableRLS();

/** Registro de importações de pacientes. O arquivo não é guardado. */
export const patientImports = pgTable("patient_imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  nutritionistId: uuid("nutritionist_id")
    .notNull()
    .references(() => nutritionists.userId, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  totalRows: integer("total_rows").notNull(),
  acceptedRows: integer("accepted_rows").notNull(),
  rejectedRows: integer("rejected_rows").notNull(),
  createdAt: createdAt(),
}).enableRLS();

/**
 * Trilha de auditoria. Sem FK em ator e paciente: o registro sobrevive à exclusão.
 * `metadata` guarda só ids e contagens, nunca dado clínico.
 */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    actorUserId: uuid("actor_user_id"),
    actorArea: appArea("actor_area"),
    action: text("action").notNull(),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    patientId: uuid("patient_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_events_patient_created_idx").on(t.patientId, t.createdAt),
    index("audit_events_actor_created_idx").on(t.actorUserId, t.createdAt),
  ],
).enableRLS();

/**
 * Assinatura do nutricionista no Mercado Pago. O estado só muda pela API (ações do nutricionista,
 * webhook e cron). Não guarda e-mail nem dado de cartão.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    // Sem default: a API gera o id antes de chamar o Mercado Pago (vira o `external_reference`).
    id: uuid("id").primaryKey(),
    nutritionistId: uuid("nutritionist_id")
      .notNull()
      .references(() => nutritionists.userId, { onDelete: "cascade" }),
    planId: text("plan_id").$type<PlanId>().notNull(),
    scheduledPlanId: text("scheduled_plan_id").$type<PlanId>(),
    scheduledFrom: timestamp("scheduled_from", { withTimezone: true }),
    status: subscriptionStatus("status").notNull(),
    mpPreapprovalId: text("mp_preapproval_id").notNull().unique(),
    nextPaymentDate: timestamp("next_payment_date", { withTimezone: true }),
    overdueSince: timestamp("overdue_since", { withTimezone: true }),
    paidUntil: timestamp("paid_until", { withTimezone: true }),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Uma assinatura aberta (pendente ou ativa) por nutricionista.
    uniqueIndex("subscriptions_nutritionist_open_key")
      .on(t.nutritionistId)
      .where(sql`${t.status} in ('pending','active')`),
    index("subscriptions_nutritionist_idx").on(t.nutritionistId, t.status),
    index("subscriptions_overdue_idx")
      .on(t.overdueSince)
      .where(sql`${t.overdueSince} is not null`),
  ],
).enableRLS();

/**
 * Subida de faixa com a diferença proporcional paga na tela com cartão ou Pix (`/v1/orders`). O valor é calculado e gravado
 * pela API ao criar a troca; a faixa só muda quando a order aprovada confere com esta linha.
 * `mpOrderId`: a order da última tentativa (consultada na leitura da tela); na troca aplicada, a que liberou a faixa; na
 * troca recusada, a que chegou depois de expirar ou de ser substituída (estorno manual).
 */
export const planChanges = pgTable(
  "plan_changes",
  {
    // Sem default: a API gera o id antes de chamar o Mercado Pago (vira o `external_reference`).
    id: uuid("id").primaryKey(),
    nutritionistId: uuid("nutritionist_id")
      .notNull()
      .references(() => nutritionists.userId, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    fromPlanId: text("from_plan_id").$type<PlanId>().notNull(),
    toPlanId: text("to_plan_id").$type<PlanId>().notNull(),
    amountCents: integer("amount_cents").notNull(),
    /** Próxima cobrança da assinatura no Mercado Pago quando a troca foi criada (fim do ciclo do cálculo). */
    cycleEnd: timestamp("cycle_end", { withTimezone: true }).notNull(),
    status: planChangeStatus("status").notNull(),
    /** Meio da última tentativa de pagamento (nulo até a primeira). */
    method: planChangeMethod("method"),
    /** Copia e cola e imagem do QR Code do Pix, para mostrar de novo enquanto a troca vale. */
    pixQrCode: text("pix_qr_code"),
    pixQrCodeBase64: text("pix_qr_code_base64"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    mpOrderId: text("mp_order_id").unique(),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("plan_changes_nutritionist_idx").on(t.nutritionistId, t.status)],
).enableRLS();

/*
 * O que o paciente contrata e paga ao nutricionista (o Nutrindo só registra; o dinheiro não passa por aqui).
 * Saldo e valor a receber são calculados na leitura. Não há `nutritionist_id`: o dono é conferido pelo paciente.
 * Ids sem default: vêm da tela, para o envio repetido não gravar duas vezes.
 */

/** Contratação: consulta avulsa (pacote de 1) ou pacote. */
export const carePackages = pgTable(
  "care_packages",
  {
    id: uuid("id").primaryKey(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    kind: carePackageKind("kind").notNull(),
    description: text("description").notNull(),
    sessionCount: smallint("session_count").notNull(),
    /** Consultas feitas antes do cadastro. */
    usedBefore: smallint("used_before").notNull().default(0),
    priceCents: integer("price_cents").notNull(),
    contractedOn: date("contracted_on").notNull(),
    paymentDueOn: date("payment_due_on"),
    validUntil: date("valid_until"),
    /** Encerrada (desistência): sai do saldo e do valor a receber. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /** Anulada (erro de lançamento): continua no histórico. */
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("care_packages_patient_idx").on(t.patientId),
    check("care_packages_count_check", sql`${t.sessionCount} between 1 and 100`),
    check("care_packages_used_check", sql`${t.usedBefore} between 0 and ${t.sessionCount}`),
    check("care_packages_single_check", sql`${t.kind} <> 'single' or (${t.sessionCount} = 1 and ${t.usedBefore} = 0)`),
    check("care_packages_price_check", sql`${t.priceCents} between 0 and 10000000`),
  ],
).enableRLS();

/** Pagamento ou devolução de uma contratação. O valor é sempre positivo. */
export const carePayments = pgTable(
  "care_payments",
  {
    id: uuid("id").primaryKey(),
    packageId: uuid("package_id")
      .notNull()
      .references(() => carePackages.id, { onDelete: "cascade" }),
    kind: carePaymentKind("kind").notNull(),
    amountCents: integer("amount_cents").notNull(),
    paidOn: date("paid_on").notNull(),
    method: carePaymentMethod("method").notNull(),
    note: text("note").notNull().default(""),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("care_payments_package_idx").on(t.packageId),
    check("care_payments_amount_check", sql`${t.amountCents} between 1 and 10000000`),
  ],
).enableRLS();

/**
 * Consulta realizada ou falta. Desconta do saldo se, e só se, tem `package_id`: realizada sem contratação é
 * cortesia; falta sem contratação é falta que não desconta.
 */
export const careSessions = pgTable(
  "care_sessions",
  {
    id: uuid("id").primaryKey(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    packageId: uuid("package_id").references(() => carePackages.id, { onDelete: "cascade" }),
    occurredOn: date("occurred_on").notNull(),
    outcome: careSessionOutcome("outcome").notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("care_sessions_patient_idx").on(t.patientId), index("care_sessions_package_idx").on(t.packageId)],
).enableRLS();

/** Link de cobrança por Pix (`/pagar/[token]`). Uma aberta por contratação; revogada não volta a valer. */
export const careCharges = pgTable(
  "care_charges",
  {
    id: uuid("id").primaryKey(),
    packageId: uuid("package_id")
      .notNull()
      .references(() => carePackages.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    /** Identificador que vai no código Pix. Não deriva do token. */
    txid: text("txid").notNull(),
    amountCents: integer("amount_cents").notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("care_charges_package_idx").on(t.packageId),
    uniqueIndex("care_charges_open_key")
      .on(t.packageId)
      .where(sql`${t.revokedAt} is null`),
    check("care_charges_amount_check", sql`${t.amountCents} between 1 and 10000000`),
  ],
).enableRLS();

/** Dados para receber do nutricionista. Tabela própria: a chave não vai junto nas leituras de `nutritionists`. */
export const pixSettings = pgTable("pix_settings", {
  nutritionistId: uuid("nutritionist_id")
    .primaryKey()
    .references(() => nutritionists.userId, { onDelete: "cascade" }),
  keyType: pixKeyType("key_type").notNull(),
  /** Normalizada no formato do Banco Central. */
  key: text("key").notNull(),
  holderName: text("holder_name").notNull(),
  city: text("city").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}).enableRLS();

export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;
export type Food = typeof foods.$inferSelect;
export type NewFood = typeof foods.$inferInsert;
export type NutritionistRow = typeof nutritionists.$inferSelect;
export type NewNutritionistRow = typeof nutritionists.$inferInsert;
export type PatientRow = typeof patients.$inferSelect;
export type NewPatientRow = typeof patients.$inferInsert;
export type InviteRow = typeof invites.$inferSelect;
export type NewInviteRow = typeof invites.$inferInsert;
export type ConsentRow = typeof consents.$inferSelect;
export type NewConsentRow = typeof consents.$inferInsert;
export type AnamnesisRow = typeof anamneses.$inferSelect;
export type NewAnamnesisRow = typeof anamneses.$inferInsert;
export type AssessmentRow = typeof assessments.$inferSelect;
export type NewAssessmentRow = typeof assessments.$inferInsert;
export type PatientGoalRow = typeof patientGoals.$inferSelect;
export type NewPatientGoalRow = typeof patientGoals.$inferInsert;
export type HouseholdMeasureRow = typeof householdMeasures.$inferSelect;
export type NewHouseholdMeasureRow = typeof householdMeasures.$inferInsert;
export type PlanRow = typeof plans.$inferSelect;
export type NewPlanRow = typeof plans.$inferInsert;
export type PlanReadRow = typeof planReads.$inferSelect;
export type NewPlanReadRow = typeof planReads.$inferInsert;
export type TemplateRow = typeof templates.$inferSelect;
export type NewTemplateRow = typeof templates.$inferInsert;
export type CheckInRow = typeof checkIns.$inferSelect;
export type NewCheckInRow = typeof checkIns.$inferInsert;
export type PatientImportRow = typeof patientImports.$inferSelect;
export type NewPatientImportRow = typeof patientImports.$inferInsert;
export type AuditEventRow = typeof auditEvents.$inferSelect;
export type NewAuditEventRow = typeof auditEvents.$inferInsert;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type NewSubscriptionRow = typeof subscriptions.$inferInsert;
export type PlanChangeRow = typeof planChanges.$inferSelect;
export type NewPlanChangeRow = typeof planChanges.$inferInsert;
export type CarePackageRow = typeof carePackages.$inferSelect;
export type NewCarePackageRow = typeof carePackages.$inferInsert;
export type CarePaymentRow = typeof carePayments.$inferSelect;
export type NewCarePaymentRow = typeof carePayments.$inferInsert;
export type CareSessionRow = typeof careSessions.$inferSelect;
export type NewCareSessionRow = typeof careSessions.$inferInsert;
export type CareChargeRow = typeof careCharges.$inferSelect;
export type NewCareChargeRow = typeof careCharges.$inferInsert;
export type PixSettingsRow = typeof pixSettings.$inferSelect;
export type NewPixSettingsRow = typeof pixSettings.$inferInsert;
