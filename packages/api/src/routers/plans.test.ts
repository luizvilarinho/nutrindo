import type { DraftContent, GoalValues } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createPlan, hasDb, recordConversions, withRollback } from "../test/harness";

const { auditEvents, foods, householdMeasures, plans } = schema;

const GOAL: GoalValues = {
  kcal: 1800,
  proteinG: 110,
  carbsG: 200,
  fatG: 60,
  fiberG: 25,
  macroInputMode: "g",
  referenceWeightKg: null,
  source: "manual",
};

const OWN = { name: "Iogurte da casa", group: null, referenceGrams: 100, kcal: 60, proteinG: 4, carbsG: 5, fatG: 3, fiberG: 0 };

function doc(items: { foodId: string; measureId?: string | null; quantity: number; grams: number }[], generalNotes = ""): DraftContent {
  return {
    meals: [
      {
        id: "ml-1",
        name: "Almoço",
        time: "12:30",
        items: items.map((i, n) => ({ id: `it-${n}`, foodId: i.foodId, quantity: i.quantity, measureId: i.measureId ?? null, grams: i.grams, substitutions: [] })),
        notes: "Sem pressa",
        options: [],
      },
    ],
    generalNotes,
  };
}

/** Feijão da TACO com a medida de referência (seed). */
async function feijao(tx: Database) {
  const [food] = await tx.select().from(foods).where(eq(foods.tacoCode, "561")).limit(1);
  const [measure] = await tx
    .select()
    .from(householdMeasures)
    .where(and(eq(householdMeasures.foodId, food!.id), isNull(householdMeasures.ownerId)))
    .limit(1);
  return { food: food!, measure: measure! };
}

async function setup(tx: Database) {
  const nutri = await createNutritionist(tx);
  const patient = await createPatient(tx, nutri.id, { name: "Ana Souza" });
  const caller = callerFor(tx, nutri);
  return { nutri, patient, caller };
}

describe.skipIf(!hasDb)("plans", () => {
  afterAll(closeTestDb);

  it("autosave com revisão: revisão velha responde CONFLICT", () =>
    withRollback(async (tx) => {
      const { patient, caller } = await setup(tx);
      const { food, measure } = await feijao(tx);
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      const { plan, revision } = await caller.plans.get({ id });
      expect(plan).toMatchObject({ title: "Novo plano", status: "rascunho", meals: [], goal: null });
      expect(revision).toBe(0);

      const saved = await caller.plans.saveDraft({ id, revision: 0, title: "Plano de dezembro", content: doc([{ foodId: food.id, measureId: measure.id, quantity: 1, grams: measure.grams }]) });
      expect(saved.revision).toBe(1);
      await expect(caller.plans.saveDraft({ id, revision: 0, title: "Outra aba", content: doc([]) })).rejects.toMatchObject({ code: "CONFLICT" });
      expect((await caller.plans.get({ id })).plan.title).toBe("Plano de dezembro");

      const goal = await caller.plans.setGoal({ id, revision: 1, values: GOAL });
      expect(goal.revision).toBe(2);
      expect((await caller.plans.get({ id })).plan.goal).toMatchObject({ kcal: 1800, editedInPlan: true });
      await expect(caller.plans.syncGoal({ id, revision: 1 })).rejects.toMatchObject({ code: "CONFLICT" });
    }));

  it("ativacao: só o 1º plano publicado da nutricionista dispara, com a origem dela", () =>
    withRollback(async (tx) => {
      const { nutri, patient } = await setup(tx);
      await tx.update(schema.nutritionists).set({ utmSource: "instagram" }).where(eq(schema.nutritionists.userId, nutri.id));
      const conversions = recordConversions();
      const caller = callerFor(tx, nutri, { conversions: conversions.track });
      const { food, measure } = await feijao(tx);
      const content = doc([{ foodId: food.id, measureId: measure.id, quantity: 1, grams: measure.grams }]);
      const { id: first } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id: first, revision: 0, title: "Plano 1", content });
      expect(await caller.plans.publish({ id: first, revision: 1 })).toEqual({ ok: true, id: first });
      // Publicar de novo o mesmo (já publicado) e um 2º plano, de outro paciente, não disparam.
      expect(await caller.plans.publish({ id: first, revision: 2 })).toMatchObject({ ok: false });
      const other = await createPatient(tx, nutri.id, { name: "Bruno" });
      const { id: second } = await caller.plans.create({ patientId: other.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id: second, revision: 0, title: "Plano 2", content });
      expect(await caller.plans.publish({ id: second, revision: 1 })).toEqual({ ok: true, id: second });
      expect(conversions.events).toEqual([{ name: "ativacao", props: { tipo: "plano", origem: "instagram" } }]);
    }));

  it("ativacao: nutricionista com plano já publicado (mesmo arquivado) não dispara", () =>
    withRollback(async (tx) => {
      const { nutri, patient } = await setup(tx);
      await createPlan(tx, patient, nutri.id, { status: "archived" });
      const conversions = recordConversions();
      const caller = callerFor(tx, nutri, { conversions: conversions.track });
      const { food, measure } = await feijao(tx);
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id, revision: 0, title: "Plano", content: doc([{ foodId: food.id, measureId: measure.id, quantity: 1, grams: measure.grams }]) });
      expect(await caller.plans.publish({ id, revision: 1 })).toEqual({ ok: true, id });
      expect(conversions.events).toEqual([]);
    }));

  it("alimento ou medida fora do catálogo da nutricionista no rascunho → BAD_REQUEST", () =>
    withRollback(async (tx) => {
      const { patient, caller } = await setup(tx);
      const other = await createNutritionist(tx);
      const { id: foreign } = await callerFor(tx, other).foods.createOwn({ ...OWN, measures: [{ label: "pote", plural: "potes", grams: 170 }] });
      const [foreignMeasure] = await tx.select().from(householdMeasures).where(eq(householdMeasures.foodId, foreign));
      const { food } = await feijao(tx);
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await expect(caller.plans.saveDraft({ id, revision: 0, title: "x", content: doc([{ foodId: foreign, quantity: 100, grams: 100 }]) })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      // Medida de outro alimento (ou de outra nutricionista) também não passa.
      await expect(
        caller.plans.saveDraft({ id, revision: 0, title: "x", content: doc([{ foodId: food.id, measureId: foreignMeasure!.id, quantity: 1, grams: 170 }]) }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));

  it("publicar congela os valores, arquiva o anterior e audita; mudar o alimento depois não muda o publicado", () =>
    withRollback(async (tx) => {
      const { patient, caller } = await setup(tx);
      const { id: ownId } = await caller.foods.createOwn({ ...OWN, measures: [{ label: "pote", plural: "potes", grams: 170 }] });
      const { food: own } = await caller.foods.get({ id: ownId });
      const { id: first } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id: first, revision: 0, title: "Versão 1", content: doc([{ foodId: ownId, measureId: own.measures[0]!.id, quantity: 1, grams: 170 }]) });

      expect((await caller.plans.publishChecks({ id: first })).warnings).toContain("Este plano não tem meta.");
      await expect(caller.plans.publish({ id: first, revision: 0 })).rejects.toMatchObject({ code: "CONFLICT" });
      expect(await caller.plans.publish({ id: first, revision: 1 })).toEqual({ ok: true, id: first });

      const published = (await caller.plans.get({ id: first })).plan;
      expect(published.status).toBe("publicado");
      expect(published.meals[0]!.items[0]!.snapshot).toMatchObject({ name: "Iogurte da casa", per100g: { kcal: 60 }, measure: { label: "pote", grams: 170 } });
      const [event] = await tx.select().from(auditEvents).where(eq(auditEvents.resourceId, first));
      expect(event).toMatchObject({ action: "plan.published", patientId: patient.id, metadata: { planId: first, revision: 1 } });

      await caller.foods.updateOwn({ id: ownId, data: { ...OWN, name: "Iogurte novo", kcal: 90, measures: [{ id: own.measures[0]!.id, label: "pote", plural: "potes", grams: 200 }] } });
      expect((await caller.plans.get({ id: first })).plan.meals).toEqual(published.meals);

      const { id: second } = await caller.plans.createDraftFrom({ planId: first });
      const draft = (await caller.plans.get({ id: second })).plan;
      expect(draft).toMatchObject({ status: "rascunho", title: "Versão 1", basedOn: { kind: "plano", name: "Versão 1" } });
      expect(draft.meals[0]!.items[0]).not.toHaveProperty("snapshot");
      expect(await caller.plans.publish({ id: second, revision: 0 })).toEqual({ ok: true, id: second });

      const summary = await caller.plans.listByPatient({ patientId: patient.id });
      expect(summary.current?.id).toBe(second);
      expect(summary.history.map((p) => p.id)).toEqual([first]);
      expect(summary.history[0]).toMatchObject({ status: "arquivado", mealCount: 1 });
      // A segunda versão foi congelada com os valores novos (90 kcal/100 g × 170 g).
      expect(summary.current?.kcal).toBeCloseTo(153);
      expect(summary.history[0]?.kcal).toBeCloseTo(102);

      // PDF: versão arquivada com os valores congelados e a preferência de números do paciente.
      const pdf = await caller.plans.pdfData({ id: first });
      expect(pdf.plan.meals).toEqual(published.meals);
      expect(pdf.patient).toEqual({ name: expect.any(String), hideNumbers: expect.any(Boolean) });

      // A versão publicada é imutável no banco (trigger), mesmo fora da API, e não volta a rascunho.
      await expect(tx.transaction((sp) => sp.update(plans).set({ status: "draft" }).where(eq(plans.id, first)))).rejects.toThrow();
      await expect(tx.update(plans).set({ content: doc([]) }).where(eq(plans.id, first))).rejects.toThrow();
    }));

  it("publicar com alimento excluído bloqueia; modelo, cópia para outro paciente e meta", () =>
    withRollback(async (tx) => {
      const { nutri, patient, caller } = await setup(tx);
      const { food } = await feijao(tx);
      const { id: ownId } = await caller.foods.createOwn({ ...OWN, measures: [] });
      await tx.insert(schema.patientGoals).values({ patientId: patient.id, kcal: 2000, proteinG: 100, carbsG: null, fatG: null, fiberG: null, source: "manual" });

      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id, revision: 0, title: "Plano", content: doc([{ foodId: ownId, quantity: 100, grams: 100 }, { foodId: food.id, quantity: 100, grams: 100 }], "Beba água") });
      await caller.foods.deleteOwn({ id: ownId });
      const checks = await caller.plans.publishChecks({ id });
      expect(checks.errors.join(" ")).toMatch(/alimento excluído/);
      const result = await caller.plans.publish({ id, revision: 1 });
      expect(result.ok).toBe(false);
      // O rascunho com o alimento excluído ainda salva (o item mostra "alimento removido").
      await caller.plans.saveDraft({ id, revision: 1, title: "Plano", content: doc([{ foodId: ownId, quantity: 50, grams: 50 }]) });

      const { id: tplId } = await caller.templates.saveFromPlan({ planId: id, name: "Base", includeGuidance: false });
      const tpl = await caller.templates.get({ id: tplId });
      expect(tpl).toMatchObject({ kind: "plano", name: "Base", generalNotes: "" });
      expect(tpl.meals[0]!.notes).toBe("");

      const other = await createPatient(tx, nutri.id, { name: "Bruno Lima" });
      const { id: fromTpl } = await caller.plans.create({ patientId: other.id, source: { kind: "modelo", templateId: tplId } });
      expect((await caller.plans.get({ id: fromTpl })).plan).toMatchObject({ title: "Base", basedOn: { kind: "modelo", name: "Base" }, goal: null });
      const { id: copy } = await caller.plans.duplicateToPatient({ planId: id, patientId: other.id });
      expect((await caller.plans.get({ id: copy })).plan.basedOn).toEqual({ kind: "plano", name: "Plano (Ana Souza)" });

      // Meta herdada da meta atual do paciente.
      const { id: withGoal } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      const list = await caller.plans.listByPatient({ patientId: patient.id });
      expect(list.drafts.find((d) => d.id === withGoal)).toMatchObject({ goalStatus: "atual", goal: { kcal: 2000, editedInPlan: false } });
      expect((await caller.plans.drafts()).map((d) => d.id)).toContain(withGoal);

      const { id: mealTpl } = await caller.templates.saveFromMeal({ planId: id, mealId: "ml-1", name: "Almoço leve", includeGuidance: true });
      const applied = await caller.plans.applyMealTemplate({ id: withGoal, revision: 0, templateId: mealTpl });
      expect(applied.revision).toBe(1);
      expect((await caller.plans.get({ id: withGoal })).plan.meals).toHaveLength(1);

      await caller.plans.deleteDraft({ id: withGoal });
      await expect(caller.plans.get({ id: withGoal })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("posse: plano, paciente e modelo de outra nutricionista respondem NOT_FOUND", () =>
    withRollback(async (tx) => {
      const { patient, caller: callerA } = await setup(tx);
      const b = await createNutritionist(tx);
      const callerB = callerFor(tx, b);
      const patientB = await createPatient(tx, b.id);
      const { id: planB } = await callerB.plans.create({ patientId: patientB.id, source: { kind: "zero" } });
      const { id: tplB } = await callerB.templates.saveFromPlan({ planId: planB, name: "Modelo da B", includeGuidance: true });
      const { id: planA } = await callerA.plans.create({ patientId: patient.id, source: { kind: "zero" } });

      const notFound = { code: "NOT_FOUND" };
      await expect(callerA.plans.get({ id: planB })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.pdfData({ id: planB })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.listByPatient({ patientId: patientB.id })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.saveDraft({ id: planB, revision: 0, title: "x", content: doc([]) })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.publish({ id: planB, revision: 0 })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.publishChecks({ id: planB })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.deleteDraft({ id: planB })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.setGoal({ id: planB, revision: 0, values: null })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.syncGoal({ id: planB, revision: 0 })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.createDraftFrom({ planId: planB })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.create({ patientId: patientB.id, source: { kind: "zero" } })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.create({ patientId: patient.id, source: { kind: "plano", planId: planB } })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.create({ patientId: patient.id, source: { kind: "modelo", templateId: tplB } })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.duplicateToPatient({ planId: planA, patientId: patientB.id })).rejects.toMatchObject(notFound);
      await expect(callerA.plans.applyMealTemplate({ id: planA, revision: 0, templateId: tplB })).rejects.toMatchObject(notFound);
      expect(await callerA.plans.drafts()).toHaveLength(1);

      await expect(callerA.templates.get({ id: tplB })).rejects.toMatchObject(notFound);
      await expect(callerA.templates.rename({ id: tplB, name: "x" })).rejects.toMatchObject(notFound);
      await expect(callerA.templates.updateDescription({ id: tplB, description: "x" })).rejects.toMatchObject(notFound);
      await expect(callerA.templates.delete({ id: tplB })).rejects.toMatchObject(notFound);
      await expect(callerA.templates.saveFromPlan({ planId: planB, name: "x", includeGuidance: true })).rejects.toMatchObject(notFound);
      expect(await callerA.templates.list({})).toEqual([]);

      await expect(callerFor(tx, null).plans.get({ id: planA })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));
});
