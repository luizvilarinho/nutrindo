import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { APP_TIME_ZONE, TERMS_VERSION, todayIn, type GoalValues, type MonthOverview, type PatientData } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { appRouter } from "./root";
import {
  callerFor,
  closeTestDb,
  createCarePackage,
  createNutritionist,
  createPatient,
  createPlan,
  createProfile,
  createSubscription,
  createUser,
  hasDb,
  linkPatient,
  withRollback,
} from "./test/harness";

// Permissões de todas as procedures do appRouter:
// - nutricionista A com ids de recursos da nutricionista B → NOT_FOUND (ou só os próprios dados);
// - paciente chamando procedure de nutricionista → FORBIDDEN;
// - área do paciente com recurso de outro vínculo → NOT_FOUND; desativado ou sem aceite → FORBIDDEN;
// - anônimo → UNAUTHORIZED (menos as públicas).
// Uma procedure nova no appRouter sem linha na tabela faz o teste falhar.

type Caller = ReturnType<typeof callerFor>;

type Ids = {
  patientA: string;
  patientB: string;
  planB: string;
  draftB: string;
  templateB: string;
  foodB: string;
  measureB: string;
  checkInB: string;
  inviteTokenB: string;
  packageB: string;
  paymentB: string;
  sessionB: string;
  chargeTokenB: string;
  month: string;
};

type Entry =
  | {
      kind: "nutritionist";
      call: (c: Caller, ids: Ids) => Promise<unknown>;
      /** Sem `own`: A com recurso de B responde NOT_FOUND. Com `own`: responde, mas só com dados de A. */
      own?: (result: never, ids: Ids) => void;
    }
  | { kind: "patient"; call: (c: Caller, ids: Ids) => Promise<unknown>; own?: (result: never, ids: Ids) => void }
  | { kind: "authed"; call: (c: Caller, ids: Ids) => Promise<unknown>; check: (c: Caller, ids: Ids) => Promise<void> }
  | { kind: "public"; call: (c: Caller, ids: Ids) => Promise<unknown> };

const PATIENT: PatientData = { name: "Paciente Novo", email: null, phone: null, birthDate: null, sex: null, objective: "", remoteCare: false };
const OWN_FOOD = { name: "Pão da casa", group: null, referenceGrams: 50, kcal: 130, proteinG: 4, carbsG: 25, fatG: 1, fiberG: 1, measures: [] };
const GOAL: GoalValues = { kcal: 1800, proteinG: 110, carbsG: 200, fatG: 60, fiberG: 25, macroInputMode: "g", referenceWeightKg: null, source: "manual" };
const CONTENT = { generalNotes: "", meals: [{ id: "m1", name: "Almoço", time: "12:00", items: [], notes: "", options: [] }] };
const PACKAGE = {
  kind: "pacote" as const,
  description: "",
  sessionCount: 4,
  usedBefore: 0,
  priceCents: 60000,
  contractedOn: "2026-01-05",
  paymentDueOn: null,
  validUntil: null,
};
const PAYMENT = { kind: "pagamento" as const, amountCents: 1000, paidOn: "2026-01-06", method: "pix" as const, note: "" };
const SESSION = { date: "2026-01-07", result: "realizada" as const };
const PIX = { keyType: "email" as const, key: "chave@exemplo.test", holderName: "Quem Recebe", city: "Natal" };
const MEASURE = { label: "fatia", plural: "fatias", grams: 25 };

/**
 * Assinatura: as ações valem só para a assinatura de quem chama. A nutricionista A, sem assinatura e sem
 * Mercado Pago no contexto, recebe a recusa da regra (o código vira o resultado).
 */
function subscriptionRefusal(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((e: unknown) => {
    if (e instanceof TRPCError && (e.code === "BAD_REQUEST" || e.code === "PRECONDITION_FAILED")) return e.code;
    throw e;
  });
}
const refused = (r: unknown) => expect(["BAD_REQUEST", "PRECONDITION_FAILED"]).toContain(r);

/** Nome que só existe nos dados da nutricionista B. */
const B_NAME = "Beatriz Exclusiva";

const PROCEDURES: Record<string, Entry> = {
  "health.ping": { kind: "public", call: (c) => c.health.ping() },

  "viewer.me": {
    kind: "authed",
    call: (c) => c.viewer.me(),
    check: async (c, ids) => expect((await c.viewer.me()).patientLinks.map((l) => l.patientId)).not.toContain(ids.patientB),
  },
  "viewer.completeOnboarding": {
    kind: "authed",
    call: (c) =>
      c.viewer.completeOnboarding({ area: "nutritionist", fullName: "Nutri A", termsVersion: TERMS_VERSION, phone: "11987654321", crnRegion: 3, crnNumber: "12345" }),
    check: async (c, ids) => {
      const viewer = await c.viewer.completeOnboarding({
        area: "nutritionist",
        fullName: "Nutri A",
        termsVersion: TERMS_VERSION,
        phone: "11987654321",
        crnRegion: 3,
        crnNumber: "12345",
      });
      expect(viewer.patientLinks.map((l) => l.patientId)).not.toContain(ids.patientB);
    },
  },

  "settings.get": {
    kind: "nutritionist",
    call: (c) => c.settings.get(),
    own: (r: { nutritionist: { name: string } }) => expect(r.nutritionist.name).not.toBe(B_NAME),
  },
  "settings.update": {
    kind: "nutritionist",
    call: (c) => c.settings.update({ settings: { inactivityDays: 4, showNumbersByDefault: true } }),
    own: (r: { ok: boolean }) => expect(r.ok).toBe(true),
  },

  "patients.list": {
    kind: "nutritionist",
    call: (c) => c.patients.list({ situation: "todos" }),
    own: (r: { rows: { id: string }[] }, ids) => expect(r.rows.map((x) => x.id)).not.toContain(ids.patientB),
  },
  "patients.get": { kind: "nutritionist", call: (c, ids) => c.patients.get({ id: ids.patientB }) },
  "patients.count": { kind: "nutritionist", call: (c) => c.patients.count(), own: (r: { total: number }) => expect(r.total).toBe(1) },
  "patients.create": {
    kind: "nutritionist",
    call: (c) => c.patients.create({ data: PATIENT, invite: "nenhum" }),
    own: (r: { id: string }) => expect(r.id).toBeTruthy(),
  },
  "patients.update": { kind: "nutritionist", call: (c, ids) => c.patients.update({ id: ids.patientB, data: PATIENT }) },
  "patients.setActive": { kind: "nutritionist", call: (c, ids) => c.patients.setActive({ id: ids.patientB, active: false }) },
  "patients.setHideNumbers": { kind: "nutritionist", call: (c, ids) => c.patients.setHideNumbers({ id: ids.patientB, hide: true }) },
  "patients.importBatch": {
    kind: "nutritionist",
    call: (c) => c.patients.importBatch({ fileName: "lista.csv", rows: [{ ...PATIENT, name: "Importado" }] }),
    own: (r: { created: unknown[] }) => expect(r.created).toHaveLength(1),
  },

  "invites.create": { kind: "nutritionist", call: (c, ids) => c.invites.create({ patientId: ids.patientB, channel: "link" }) },
  "invites.revoke": { kind: "nutritionist", call: (c, ids) => c.invites.revoke({ patientId: ids.patientB }) },
  "invites.queue": { kind: "nutritionist", call: (c, ids) => c.invites.queue({ patientIds: [ids.patientB] }) },
  "invites.preview": { kind: "public", call: (c, ids) => c.invites.preview({ token: ids.inviteTokenB }) },
  "invites.accept": {
    kind: "authed",
    call: (c, ids) => c.invites.accept({ token: ids.inviteTokenB, termsVersion: TERMS_VERSION, acceptTcle: true }),
    check: async (c, ids) =>
      expect(c.invites.accept({ token: ids.inviteTokenB, termsVersion: TERMS_VERSION, acceptTcle: true })).rejects.toMatchObject({ code: "BAD_REQUEST" }),
  },

  "clinical.saveAnamnesis": {
    kind: "nutritionist",
    call: (c, ids) =>
      c.clinical.saveAnamnesis({
        patientId: ids.patientB,
        data: { objectives: "", routine: "", physicalActivity: "", preferences: "", aversions: "", restrictions: "", professionalNotes: "" },
      }),
  },
  "clinical.addAssessment": {
    kind: "nutritionist",
    call: (c, ids) => c.clinical.addAssessment({ patientId: ids.patientB, date: "2026-01-10", weightKg: "70", heightM: "1,70" }),
  },
  "clinical.saveGoal": { kind: "nutritionist", call: (c, ids) => c.clinical.saveGoal({ patientId: ids.patientB, values: GOAL }) },

  "followUp.adherence": { kind: "nutritionist", call: (c, ids) => c.followUp.adherence({ patientId: ids.patientB, days: 7 }) },
  "followUp.checkIns": { kind: "nutritionist", call: (c, ids) => c.followUp.checkIns({ patientId: ids.patientB }) },
  "followUp.calendar": { kind: "nutritionist", call: (c, ids) => c.followUp.calendar({ patientId: ids.patientB, month: ids.month }) },
  "followUp.dashboard": {
    kind: "nutritionist",
    call: (c) => c.followUp.dashboard(),
    own: (r: object) => expect(JSON.stringify(r)).not.toContain(B_NAME),
  },
  // Janeiro de 2026: mês dos lançamentos da B no setup.
  "followUp.month": {
    kind: "nutritionist",
    call: (c) => c.followUp.month({ month: "2026-01" }),
    own: (r: MonthOverview) => {
      expect(r.payments).toEqual([]);
      expect(r.summary).toMatchObject({ paidCents: 0, sessionsDone: 0, patientsSeen: 0 });
    },
  },
  "followUp.search": {
    kind: "nutritionist",
    call: (c) => c.followUp.search({ query: B_NAME }),
    own: (r: { patients: unknown[]; foods: unknown[] }) => expect(r).toEqual({ patients: [], foods: [] }),
  },

  "foods.search": { kind: "nutritionist", call: (c) => c.foods.search({ query: B_NAME, limit: 5 }), own: (r: unknown[]) => expect(r).toEqual([]) },
  "foods.catalog": {
    kind: "nutritionist",
    call: (c) => c.foods.catalog({ source: "proprio", limit: 50 }),
    own: (r: { items: { name: string }[] }) => expect(r.items.map((f) => f.name)).not.toContain(B_NAME),
  },
  "foods.overview": { kind: "nutritionist", call: (c) => c.foods.overview(), own: (r: object) => expect(JSON.stringify(r)).not.toContain(B_NAME) },
  "foods.get": { kind: "nutritionist", call: (c, ids) => c.foods.get({ id: ids.foodB }) },
  "foods.byIds": { kind: "nutritionist", call: (c, ids) => c.foods.byIds({ ids: [ids.foodB] }), own: (r: unknown[]) => expect(r).toEqual([]) },
  "foods.recent": { kind: "nutritionist", call: (c) => c.foods.recent(), own: (r: unknown[]) => expect(r).toEqual([]) },
  "foods.createOwn": { kind: "nutritionist", call: (c) => c.foods.createOwn(OWN_FOOD), own: (r: { id: string }) => expect(r.id).toBeTruthy() },
  "foods.updateOwn": { kind: "nutritionist", call: (c, ids) => c.foods.updateOwn({ id: ids.foodB, data: OWN_FOOD }) },
  "foods.deleteOwn": { kind: "nutritionist", call: (c, ids) => c.foods.deleteOwn({ id: ids.foodB }) },
  "foods.measures.add": { kind: "nutritionist", call: (c, ids) => c.foods.measures.add({ foodId: ids.foodB, ...MEASURE }) },
  "foods.measures.update": { kind: "nutritionist", call: (c, ids) => c.foods.measures.update({ id: ids.measureB, ...MEASURE }) },
  "foods.measures.review": { kind: "nutritionist", call: (c, ids) => c.foods.measures.review({ id: ids.measureB, grams: 30 }) },
  "foods.measures.remove": { kind: "nutritionist", call: (c, ids) => c.foods.measures.remove({ id: ids.measureB }) },

  "templates.list": { kind: "nutritionist", call: (c) => c.templates.list({}), own: (r: { builtIn: boolean }[]) => expect(r.filter((t) => !t.builtIn)).toEqual([]) },
  "templates.get": { kind: "nutritionist", call: (c, ids) => c.templates.get({ id: ids.templateB }) },
  "templates.saveFromPlan": {
    kind: "nutritionist",
    call: (c, ids) => c.templates.saveFromPlan({ planId: ids.planB, name: "Cópia", includeGuidance: true }),
  },
  "templates.saveFromMeal": {
    kind: "nutritionist",
    call: (c, ids) => c.templates.saveFromMeal({ planId: ids.planB, mealId: "m1", name: "Cópia", includeGuidance: true }),
  },
  "templates.rename": { kind: "nutritionist", call: (c, ids) => c.templates.rename({ id: ids.templateB, name: "Outro" }) },
  "templates.updateDescription": { kind: "nutritionist", call: (c, ids) => c.templates.updateDescription({ id: ids.templateB, description: "x" }) },
  "templates.delete": { kind: "nutritionist", call: (c, ids) => c.templates.delete({ id: ids.templateB }) },

  "plans.listByPatient": { kind: "nutritionist", call: (c, ids) => c.plans.listByPatient({ patientId: ids.patientB }) },
  "plans.get": { kind: "nutritionist", call: (c, ids) => c.plans.get({ id: ids.planB }) },
  "plans.drafts": { kind: "nutritionist", call: (c) => c.plans.drafts(), own: (r: unknown[]) => expect(r).toEqual([]) },
  "plans.create": { kind: "nutritionist", call: (c, ids) => c.plans.create({ patientId: ids.patientB, source: { kind: "zero" } }) },
  "plans.createDraftFrom": { kind: "nutritionist", call: (c, ids) => c.plans.createDraftFrom({ planId: ids.planB }) },
  "plans.duplicateToPatient": { kind: "nutritionist", call: (c, ids) => c.plans.duplicateToPatient({ planId: ids.planB, patientId: ids.patientA }) },
  "plans.saveDraft": { kind: "nutritionist", call: (c, ids) => c.plans.saveDraft({ id: ids.draftB, revision: 0, title: "X", content: CONTENT }) },
  "plans.deleteDraft": { kind: "nutritionist", call: (c, ids) => c.plans.deleteDraft({ id: ids.draftB }) },
  "plans.setGoal": { kind: "nutritionist", call: (c, ids) => c.plans.setGoal({ id: ids.draftB, revision: 0, values: null }) },
  "plans.syncGoal": { kind: "nutritionist", call: (c, ids) => c.plans.syncGoal({ id: ids.draftB, revision: 0 }) },
  "plans.applyMealTemplate": {
    kind: "nutritionist",
    call: (c, ids) => c.plans.applyMealTemplate({ id: ids.draftB, revision: 0, templateId: ids.templateB }),
  },
  "plans.publishChecks": { kind: "nutritionist", call: (c, ids) => c.plans.publishChecks({ id: ids.draftB }) },
  "plans.publish": { kind: "nutritionist", call: (c, ids) => c.plans.publish({ id: ids.draftB, revision: 0 }) },
  "plans.updateNotes": { kind: "nutritionist", call: (c, ids) => c.plans.updateNotes({ id: ids.planB, revision: 0, generalNotes: "x" }) },
  "plans.edit": { kind: "nutritionist", call: (c, ids) => c.plans.edit({ planId: ids.planB }) },
  "plans.unpublish": { kind: "nutritionist", call: (c, ids) => c.plans.unpublish({ id: ids.planB, revision: 0 }) },
  "plans.setEndDate": { kind: "nutritionist", call: (c, ids) => c.plans.setEndDate({ id: ids.planB, revision: 0, endsOn: null }) },
  "plans.pdfData": { kind: "nutritionist", call: (c, ids) => c.plans.pdfData({ id: ids.planB }) },

  "exports.full": { kind: "nutritionist", call: (c) => c.exports.full(), own: (r: { files: { content: string }[] }) => expect(JSON.stringify(r)).not.toContain(B_NAME) },
  // Só a exportação que a A acabou de fazer na linha de cima (a da B, feita no setup, não aparece).
  "exports.recent": { kind: "nutritionist", call: (c) => c.exports.recent(), own: (r: unknown[]) => expect(r).toHaveLength(1) },

  // Janeiro de 2026: mês dos lançamentos da B no setup.
  "exports.month": {
    kind: "nutritionist",
    call: (c) => c.exports.month({ month: "2026-01", withNames: true }),
    own: (r: { files: { content: string }[] }) => {
      expect(JSON.stringify(r)).not.toContain(B_NAME);
      // Só o cabeçalho: nem o valor da B, sem nome, pode aparecer.
      expect(r.files.at(-1)!.content.match(/<row /g)).toHaveLength(1);
    },
  },

  "subscription.get": {
    kind: "nutritionist",
    call: (c) => c.subscription.get(),
    own: (r: { planId: string; status: string }) => expect(r).toMatchObject({ planId: "inicial", status: "free" }),
  },
  "subscription.startCheckout": {
    kind: "nutritionist",
    call: (c) => subscriptionRefusal(c.subscription.startCheckout({ planId: "essencial", cardToken: "tok" })),
    own: refused,
  },
  "subscription.regularize": { kind: "nutritionist", call: (c) => subscriptionRefusal(c.subscription.regularize({ cardToken: "tok" })), own: refused },
  "subscription.upgradeQuote": {
    kind: "nutritionist",
    call: (c) => subscriptionRefusal(c.subscription.upgradeQuote({ planId: "profissional" })),
    own: refused,
  },
  "subscription.upgrade": {
    kind: "nutritionist",
    call: (c) => subscriptionRefusal(c.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } })),
    own: refused,
  },
  "subscription.upgradePix": { kind: "nutritionist", call: (c) => c.subscription.upgradePix({ planId: "profissional" }), own: (r: unknown) => expect(r).toBeNull() },
  "subscription.scheduleDowngrade": {
    kind: "nutritionist",
    call: (c) => subscriptionRefusal(c.subscription.scheduleDowngrade({ planId: "essencial" })),
    own: refused,
  },
  "subscription.cancelScheduledChange": { kind: "nutritionist", call: (c) => subscriptionRefusal(c.subscription.cancelScheduledChange()), own: refused },
  "subscription.cancel": { kind: "nutritionist", call: (c) => subscriptionRefusal(c.subscription.cancel()), own: refused },

  // Dados válidos em todas, para a recusa vir do dono e não da validação.
  "care.byPatient": { kind: "nutritionist", call: (c, ids) => c.care.byPatient({ patientId: ids.patientB }) },
  "care.createPackage": { kind: "nutritionist", call: (c, ids) => c.care.createPackage({ id: randomUUID(), patientId: ids.patientB, data: PACKAGE }) },
  "care.updatePackage": {
    kind: "nutritionist",
    call: (c, ids) => c.care.updatePackage({ patientId: ids.patientB, packageId: ids.packageB, data: PACKAGE, updatedAt: new Date().toISOString() }),
  },
  "care.closePackage": { kind: "nutritionist", call: (c, ids) => c.care.closePackage({ patientId: ids.patientB, packageId: ids.packageB }) },
  "care.voidPackage": { kind: "nutritionist", call: (c, ids) => c.care.voidPackage({ patientId: ids.patientB, packageId: ids.packageB }) },
  "care.addPayment": {
    kind: "nutritionist",
    call: (c, ids) => c.care.addPayment({ id: randomUUID(), patientId: ids.patientB, packageId: ids.packageB, data: PAYMENT }),
  },
  "care.voidPayment": { kind: "nutritionist", call: (c, ids) => c.care.voidPayment({ patientId: ids.patientB, paymentId: ids.paymentB }) },
  "care.addSession": {
    kind: "nutritionist",
    call: (c, ids) => c.care.addSession({ id: randomUUID(), patientId: ids.patientB, data: SESSION, use: { kind: "pacote", packageId: ids.packageB } }),
  },
  "care.voidSession": { kind: "nutritionist", call: (c, ids) => c.care.voidSession({ patientId: ids.patientB, sessionId: ids.sessionB }) },
  "care.createCharge": {
    kind: "nutritionist",
    call: (c, ids) => c.care.createCharge({ id: randomUUID(), patientId: ids.patientB, packageId: ids.packageB, amountCents: 1000 }),
  },
  "care.publicCharge": { kind: "public", call: (c, ids) => c.care.publicCharge({ token: ids.chargeTokenB }) },

  // A nutricionista B tem chave cadastrada; a A, não.
  "pix.get": { kind: "nutritionist", call: (c) => c.pix.get(), own: (r: object) => expect(r).toMatchObject({ pix: null, openCharges: 0 }) },
  "pix.save": { kind: "nutritionist", call: (c) => c.pix.save(PIX), own: (r: object) => expect(r).toMatchObject({ revokedCharges: 0 }) },
  "pix.remove": { kind: "nutritionist", call: (c) => c.pix.remove(), own: (r: object) => expect(r).toMatchObject({ revokedCharges: 0 }) },

  "patientArea.home": {
    kind: "authed",
    call: (c) => c.patientArea.home(),
    check: async (c, ids) => expect((await c.patientArea.home()).plan?.id).not.toBe(ids.planB),
  },
  "patientArea.profile": {
    kind: "authed",
    call: (c) => c.patientArea.profile(),
    check: async (c, ids) => expect((await c.patientArea.profile()).patientId).not.toBe(ids.patientB),
  },
  "patientArea.markPlanRead": { kind: "patient", call: (c, ids) => c.patientArea.markPlanRead({ planId: ids.planB }) },
  "patientArea.checkIn.upsert": { kind: "patient", call: (c, ids) => c.patientArea.checkIn.upsert({ planId: ids.planB, mealId: "m1", status: "segui" }) },
  "patientArea.checkIn.setNote": { kind: "patient", call: (c, ids) => c.patientArea.checkIn.setNote({ id: ids.checkInB, note: "oi" }) },
  "patientArea.progress": {
    kind: "patient",
    call: (c, ids) => c.patientArea.progress({ month: ids.month }),
    own: (r: { checkIns: { patientId: string }[] }, ids) => expect(r.checkIns.map((x) => x.patientId)).not.toContain(ids.patientB),
  },
};

/** Paciente com conta e vínculo aceito, e o plano publicado. */
async function linkedPatient(tx: Database, nutritionistId: string, opts: { name?: string; active?: boolean; remoteCare?: boolean; consents?: ("lgpd" | "tcle")[] } = {}) {
  const patient = await createPatient(tx, nutritionistId, { name: opts.name, active: opts.active, remoteCare: opts.remoteCare });
  const user = await createUser(tx);
  await createProfile(tx, user, { defaultArea: "patient" });
  await linkPatient(tx, patient, user, opts.consents ? { consents: opts.consents } : {});
  const plan = await createPlan(tx, patient, nutritionistId);
  return { patient, user, plan };
}

async function setup(tx: Database) {
  const a = await createNutritionist(tx, { fullName: "Nutri A" });
  const b = await createNutritionist(tx, { fullName: B_NAME });
  const patientA = await createPatient(tx, a.id, { name: "Paciente da A" });

  const ofB = await linkedPatient(tx, b.id, { name: B_NAME });
  await createSubscription(tx, b.id, { planId: "profissional", overdueSince: new Date() });
  const draftB = await createPlan(tx, ofB.patient, b.id, { status: "draft" });
  const [template] = await tx
    .insert(schema.templates)
    .values({ nutritionistId: b.id, kind: "plan", name: B_NAME, content: CONTENT })
    .returning({ id: schema.templates.id });
  const [food] = await tx
    .insert(schema.foods)
    .values({ name: B_NAME, source: "nutritionist", status: "approved", ownerId: b.id, energyKcal: 80 })
    .returning({ id: schema.foods.id });
  const [measure] = await tx
    .insert(schema.householdMeasures)
    .values({ foodId: food!.id, ownerId: b.id, label: "pote", plural: "potes", grams: 120, source: "nutritionist" })
    .returning({ id: schema.householdMeasures.id });
  const [checkIn] = await tx
    .insert(schema.checkIns)
    .values({
      patientId: ofB.patient.id,
      planId: ofB.plan.id,
      mealId: "m1",
      mealName: "Café da manhã",
      date: todayIn(APP_TIME_ZONE, new Date()),
      status: "followed",
      note: B_NAME,
    })
    .returning({ id: schema.checkIns.id });
  await callerFor(tx, b).pix.save({ ...PIX, holderName: B_NAME });
  const packageB = await createCarePackage(tx, ofB.patient, { description: B_NAME, paidCents: 20000, sessions: 1 });
  const careB = await callerFor(tx, b).care.byPatient({ patientId: ofB.patient.id });
  const charge = await callerFor(tx, b).care.createCharge({ id: randomUUID(), patientId: ofB.patient.id, packageId: packageB.id, amountCents: 5000 });
  await callerFor(tx, b).exports.full();
  const [invite] = await tx.select({ token: schema.invites.token }).from(schema.invites).where(eq(schema.invites.patientId, ofB.patient.id)).limit(1);

  const ids: Ids = {
    patientA: patientA.id,
    patientB: ofB.patient.id,
    planB: ofB.plan.id,
    draftB: draftB.id,
    templateB: template!.id,
    foodB: food!.id,
    measureB: measure!.id,
    checkInB: checkIn!.id,
    inviteTokenB: invite!.token,
    packageB: packageB.id,
    paymentB: careB.history.find((e) => e.type === "pagamento")!.id,
    sessionB: careB.history.find((e) => e.type === "consulta")!.id,
    chargeTokenB: charge.token,
    month: todayIn(APP_TIME_ZONE, new Date()).slice(0, 7),
  };
  return { a, b, ofB, ids };
}

/** Chaves "router.procedure" de todo o appRouter. */
function routerKeys(): string[] {
  return Object.keys(appRouter._def.procedures).sort();
}

describe.skipIf(!hasDb)("permissões de todas as procedures", () => {
  afterAll(closeTestDb);

  it("a tabela cobre todas as procedures do appRouter", () => {
    expect(Object.keys(PROCEDURES).sort()).toEqual(routerKeys());
  });

  it("anônimo recebe UNAUTHORIZED (menos as públicas)", () =>
    withRollback(async (tx) => {
      const { ids } = await setup(tx);
      const anon = callerFor(tx, null);
      for (const [key, entry] of Object.entries(PROCEDURES)) {
        if (entry.kind === "public") {
          await expect(entry.call(anon, ids), key).resolves.toBeDefined();
          continue;
        }
        await expect(entry.call(anon, ids), key).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      }
    }));

  it("nutricionista A com recursos da nutricionista B: NOT_FOUND ou só os próprios dados", () =>
    withRollback(async (tx) => {
      const { a, ids } = await setup(tx);
      const caller = callerFor(tx, a);
      for (const [key, entry] of Object.entries(PROCEDURES)) {
        if (entry.kind === "nutritionist") {
          if (entry.own) entry.own((await entry.call(caller, ids)) as never, ids);
          else await expect(entry.call(caller, ids), key).rejects.toMatchObject({ code: "NOT_FOUND" });
        } else if (entry.kind === "patient") {
          await expect(entry.call(caller, ids), key).rejects.toMatchObject({ code: "FORBIDDEN" });
        } else if (entry.kind === "authed") {
          await entry.check(caller, ids);
        }
      }
    }));

  it("care: paciente da A com contratação, pagamento e consulta da B responde NOT_FOUND", () =>
    withRollback(async (tx) => {
      const { a, ids } = await setup(tx);
      const { care } = callerFor(tx, a);
      const patientId = ids.patientA;
      const calls: [string, () => Promise<unknown>][] = [
        ["updatePackage", () => care.updatePackage({ patientId, packageId: ids.packageB, data: PACKAGE, updatedAt: new Date().toISOString() })],
        ["closePackage", () => care.closePackage({ patientId, packageId: ids.packageB })],
        ["voidPackage", () => care.voidPackage({ patientId, packageId: ids.packageB })],
        ["addPayment", () => care.addPayment({ id: randomUUID(), patientId, packageId: ids.packageB, data: PAYMENT })],
        ["voidPayment", () => care.voidPayment({ patientId, paymentId: ids.paymentB })],
        ["addSession", () => care.addSession({ id: randomUUID(), patientId, data: SESSION, use: { kind: "pacote", packageId: ids.packageB } })],
        ["voidSession", () => care.voidSession({ patientId, sessionId: ids.sessionB })],
        ["createCharge", () => care.createCharge({ id: randomUUID(), patientId, packageId: ids.packageB, amountCents: 1000 })],
      ];
      for (const [name, call] of calls) await expect(call(), name).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("paciente não chama procedure de nutricionista", () =>
    withRollback(async (tx) => {
      const { ofB, ids } = await setup(tx);
      const caller = callerFor(tx, ofB.user);
      for (const [key, entry] of Object.entries(PROCEDURES)) {
        if (entry.kind !== "nutritionist") continue;
        await expect(entry.call(caller, ids), key).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
    }));

  it("área do paciente: outro vínculo → NOT_FOUND; desativado e sem aceite → FORBIDDEN", () =>
    withRollback(async (tx) => {
      const { a, ids } = await setup(tx);
      const other = await linkedPatient(tx, a.id, { name: "Outro paciente" });
      const paused = await linkedPatient(tx, a.id, { active: false });
      const pending = await linkedPatient(tx, a.id, { remoteCare: true, consents: ["lgpd"] });

      const otherCaller = callerFor(tx, other.user);
      for (const [key, entry] of Object.entries(PROCEDURES)) {
        if (entry.kind === "patient") {
          if (entry.own) entry.own((await entry.call(otherCaller, ids)) as never, ids);
          else await expect(entry.call(otherCaller, ids), key).rejects.toMatchObject({ code: "NOT_FOUND" });
        } else if (entry.kind === "authed" && key.startsWith("patientArea.")) {
          await entry.check(otherCaller, ids);
        }
      }

      for (const blocked of [paused, pending]) {
        const caller = callerFor(tx, blocked.user);
        expect((await caller.patientArea.home()).state).toBe("bloqueado");
        expect((await caller.patientArea.profile()).patientId).toBeNull();
        for (const [key, entry] of Object.entries(PROCEDURES)) {
          if (entry.kind !== "patient") continue;
          await expect(entry.call(caller, ids), key).rejects.toMatchObject({ code: "FORBIDDEN" });
        }
      }
    }));

  it("nutricionista A com o próprio recurso e o de B no mesmo pedido: NOT_FOUND", () =>
    withRollback(async (tx) => {
      const { a, ids } = await setup(tx);
      const caller = callerFor(tx, a);
      const ownPlan = await createPlan(tx, { id: ids.patientA }, a.id);
      const ownDraft = await createPlan(tx, { id: ids.patientA }, a.id, { status: "draft" });
      await expect(caller.plans.duplicateToPatient({ planId: ownPlan.id, patientId: ids.patientB })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.plans.applyMealTemplate({ id: ownDraft.id, revision: 0, templateId: ids.templateB })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("plano duplicado de outro paciente não leva o nome dele ao paciente nem ao PDF", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const origin = await createPatient(tx, a.id, { name: "Ana Origem Sigilosa" });
      const target = await linkedPatient(tx, a.id, { name: "Bruno Destino" });
      const source = await createPlan(tx, origin, a.id);
      const nutri = callerFor(tx, a);

      const { id } = await nutri.plans.duplicateToPatient({ planId: source.id, patientId: target.patient.id });
      // A nutricionista continua vendo de onde veio a cópia.
      expect((await nutri.plans.get({ id })).plan.basedOn).toEqual({ kind: "plano", name: "Plano (Ana Origem Sigilosa)" });
      // O nome não fica gravado no plano.
      const [row] = await tx.select({ basedOn: schema.plans.basedOn }).from(schema.plans).where(eq(schema.plans.id, id));
      expect(JSON.stringify(row)).not.toContain("Ana Origem");

      // A cópia vira o plano vigente do paciente de destino.
      await tx.update(schema.plans).set({ status: "archived", archivedAt: new Date() }).where(eq(schema.plans.id, target.plan.id));
      await tx.update(schema.plans).set({ status: "published", publishedAt: new Date() }).where(eq(schema.plans.id, id));

      const home = await callerFor(tx, target.user).patientArea.home();
      expect(home.plan?.id).toBe(id);
      expect(home.plan?.basedOn).toBeNull();
      expect(JSON.stringify(home)).not.toContain("Ana Origem");
      expect(JSON.stringify(await nutri.plans.pdfData({ id }))).not.toContain("Ana Origem");
    }));
});
