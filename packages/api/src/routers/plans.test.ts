import { addDays, APP_TIME_ZONE, todayIn, type DraftContent, type GoalValues } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { and, eq, isNull, sql } from "drizzle-orm";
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

/** Ciclo de carboidratos: "a" (proteica, 100 g) e "b" (carboidrato, 300 g), domingo livre. */
function cycle(foodId: string): DraftContent {
  const [meal] = doc([]).meals;
  const item = (grams: number) => ({ id: `it-${grams}`, foodId, quantity: grams, measureId: null, grams, substitutions: [] });
  return {
    days: [
      { id: "a", name: "Proteica", weekdays: [0, 1, 3, 4] },
      { id: "b", name: "Carboidrato", weekdays: [2, 5] },
    ],
    meals: [
      { ...meal!, id: "p", dayId: "a", items: [item(100)] },
      { ...meal!, id: "c", dayId: "b", items: [item(300)] },
    ],
    generalNotes: "",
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
      const before = (await caller.plans.get({ id: first })).revision;
      expect(await caller.plans.publish({ id: second, revision: 0 })).toEqual({ ok: true, id: second });
      // A revisão sobe ao arquivar: é por ela que a tela aberta no plano antigo percebe a troca.
      expect((await caller.plans.get({ id: first })).revision).toBe(before + 1);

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

  it("dietas por dia: salvar, publicar, duplicar, virar modelo e aplicar modelo de refeição mantêm os dias", () =>
    withRollback(async (tx) => {
      const { nutri, patient, caller } = await setup(tx);
      const { food } = await feijao(tx);
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      const content = cycle(food.id);
      await caller.plans.saveDraft({ id, revision: 0, title: "Ciclo", content });
      expect((await caller.plans.get({ id })).plan).toMatchObject(content);
      const names = content.days!.map(({ id: dayId, name }) => ({ id: dayId, name }));
      expect((await caller.plans.drafts()).find((d) => d.id === id)?.days).toEqual(names);

      // Refeição de modelo: em plano com dietas, precisa dizer em qual entra.
      const { id: mealTpl } = await caller.templates.saveFromMeal({ planId: id, mealId: "p", name: "Refeição", includeGuidance: true });
      expect((await caller.templates.get({ id: mealTpl })).meals[0]).not.toHaveProperty("dayId");
      await expect(caller.plans.applyMealTemplate({ id, revision: 1, templateId: mealTpl })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(caller.plans.applyMealTemplate({ id, revision: 1, templateId: mealTpl, dayId: "outra" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await caller.plans.applyMealTemplate({ id, revision: 1, templateId: mealTpl, dayId: "b" });
      expect((await caller.plans.get({ id })).plan.meals.map((m) => m.dayId)).toEqual(["a", "b", "b"]);

      // Dieta sem dia bloqueia; domingo livre não.
      const noDay = { ...content, days: [content.days![0]!, { ...content.days![1]!, weekdays: [] }] };
      await caller.plans.saveDraft({ id, revision: 2, title: "Ciclo", content: noDay });
      expect(await caller.plans.publish({ id, revision: 3 })).toMatchObject({ ok: false, errors: ['A dieta "Carboidrato" não tem dia da semana.'] });
      await caller.plans.saveDraft({ id, revision: 3, title: "Ciclo", content });
      expect(await caller.plans.publish({ id, revision: 4 })).toMatchObject({ ok: true });

      const current = (await caller.plans.listByPatient({ patientId: patient.id })).current!;
      const per100 = Number(food.energyKcal);
      expect(current).toMatchObject({ dayCount: 2, mealCount: 2 });
      expect(current.kcal).toBeCloseTo(per100);
      expect(current.kcalMax).toBeCloseTo(per100 * 3);
      expect(current).not.toHaveProperty("days");

      const { id: again } = await caller.plans.createDraftFrom({ planId: id });
      const { id: tpl } = await caller.templates.saveFromPlan({ planId: id, name: "Ciclo", includeGuidance: true });
      const other = await createPatient(tx, nutri.id, { name: "Bruno Lima" });
      const { id: fromTpl } = await caller.plans.create({ patientId: other.id, source: { kind: "modelo", templateId: tpl } });
      for (const copy of [(await caller.plans.get({ id: again })).plan, await caller.templates.get({ id: tpl }), (await caller.plans.get({ id: fromTpl })).plan]) {
        expect(copy.days).toEqual(content.days);
        expect(copy.meals.map((m) => m.dayId)).toEqual(["a", "b"]);
      }

      // Aba com a versão antiga do app apagaria as dietas: é recusada.
      const meals = content.meals;
      await expect(caller.plans.saveDraft({ id: again, revision: 0, title: "x", content: { meals, generalNotes: "" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));

  it("fim do plano ao publicar: de hoje até um ano, ou sem data", () =>
    withRollback(async (tx) => {
      const { patient, caller } = await setup(tx);
      const { food } = await feijao(tx);
      const today = todayIn(APP_TIME_ZONE, new Date());
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id, revision: 0, title: "Plano", content: doc([{ foodId: food.id, quantity: 100, grams: 100 }]) });
      for (const endsOn of [addDays(today, -1), addDays(today, 366)])
        await expect(caller.plans.publish({ id, revision: 1, endsOn })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await caller.plans.publish({ id, revision: 1, endsOn: addDays(today, 30) });
      expect((await caller.plans.get({ id })).plan.endsOn).toBe(addDays(today, 30));
      // A cópia para o próximo plano não leva a data.
      const { id: next } = await caller.plans.createDraftFrom({ planId: id });
      expect((await caller.plans.get({ id: next })).plan.endsOn).toBeNull();
    }));

  it("orientações e fim mudam no publicado, sem nova versão; refeições, rascunho e arquivado não", () =>
    withRollback(async (tx) => {
      const { nutri, patient, caller } = await setup(tx);
      const { id } = await createPlan(tx, patient, nutri.id);
      const before = await caller.plans.get({ id });
      const generalNotes = 'Beba "2 L" de água\\dia.\nEvite açúcar: 100% \'zero\'.';
      const saved = await caller.plans.updateNotes({ id, revision: 0, generalNotes });
      expect(saved.revision).toBe(1);
      const after = await caller.plans.get({ id });
      expect(after.plan).toMatchObject({ generalNotes, meals: before.plan.meals, publishedAt: before.plan.publishedAt, status: "publicado" });

      // Segunda aba, com a revisão antiga.
      await expect(caller.plans.updateNotes({ id, revision: 0, generalNotes: "outra" })).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(caller.plans.updateNotes({ id, revision: 1, generalNotes: "x".repeat(5001) })).rejects.toMatchObject({ code: "BAD_REQUEST" });

      const today = todayIn(APP_TIME_ZONE, new Date());
      await expect(caller.plans.setEndDate({ id, revision: 1, endsOn: addDays(today, -1) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await caller.plans.setEndDate({ id, revision: 1, endsOn: addDays(today, 45) });
      expect((await caller.plans.get({ id })).plan.endsOn).toBe(addDays(today, 45));
      await caller.plans.setEndDate({ id, revision: 2, endsOn: null });
      expect((await caller.plans.get({ id })).plan.endsOn).toBeNull();

      const events = await tx.select().from(auditEvents).where(eq(auditEvents.resourceId, id));
      expect(events.map((e) => e.action).sort()).toEqual(["plan.end_changed", "plan.end_changed", "plan.notes_updated"]);
      expect(JSON.stringify(events)).not.toContain("açúcar");

      for (const status of ["draft", "archived"] as const) {
        const { id: other } = await createPlan(tx, patient, nutri.id, { status });
        await expect(caller.plans.updateNotes({ id: other, revision: 0, generalNotes: "x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(caller.plans.setEndDate({ id: other, revision: 0, endsOn: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      }
      const stranger = callerFor(tx, await createNutritionist(tx));
      await expect(stranger.plans.updateNotes({ id, revision: 3, generalNotes: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(stranger.plans.setEndDate({ id, revision: 3, endsOn: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("editar: uma edição por plano, com as mesmas refeições e a meta do plano; publicar substitui", () =>
    withRollback(async (tx) => {
      const { nutri, patient, caller } = await setup(tx);
      const { food } = await feijao(tx);
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id, revision: 0, title: "Plano", content: { ...doc([{ foodId: food.id, quantity: 100, grams: 100 }]), supplements: "Creatina 3 g" } });
      await caller.plans.setGoal({ id, revision: 1, values: GOAL });
      await expect(caller.plans.edit({ planId: id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await caller.plans.publish({ id, revision: 2 });

      // Uma cópia comum do mesmo plano não é confundida com a edição.
      const copy = await caller.plans.createDraftFrom({ planId: id });
      const edit = await caller.plans.edit({ planId: id });
      expect(edit.resumed).toBe(false);
      expect(edit.id).not.toBe(copy.id);
      expect(await caller.plans.edit({ planId: id })).toEqual({ id: edit.id, resumed: true });

      const opened = await caller.plans.get({ id: edit.id });
      expect(opened.origin).toEqual({ isEdit: true, newerTexts: [] });
      expect(opened.plan).toMatchObject({ supplements: "Creatina 3 g", goal: { kcal: 1800 }, meals: [{ id: "ml-1" }] });
      expect((await caller.plans.get({ id: copy.id })).origin).toBeNull();
      const before = await caller.plans.listByPatient({ patientId: patient.id });
      expect(before.current?.id).toBe(id);
      expect(Object.fromEntries(before.drafts.map((d) => [d.id, d.editOf]))).toEqual({ [edit.id]: id, [copy.id]: null });

      await caller.plans.publish({ id: edit.id, revision: 0 });
      const after = await caller.plans.listByPatient({ patientId: patient.id });
      expect(after.current?.id).toBe(edit.id);
      expect(after.history.map((h) => h.id)).toEqual([id]);

      // Outro paciente: refeições com id novo e sem a suplementação. Modelo: sem a suplementação.
      const other = await createPatient(tx, nutri.id);
      const { id: dup } = await caller.plans.duplicateToPatient({ planId: edit.id, patientId: other.id });
      const { plan: dupPlan } = await caller.plans.get({ id: dup });
      expect(dupPlan.meals[0]!.id).not.toBe("ml-1");
      expect(dupPlan).not.toHaveProperty("supplements");
      const { id: viaDialog } = await caller.plans.create({ patientId: other.id, source: { kind: "plano", planId: edit.id } });
      expect((await caller.plans.get({ id: viaDialog })).plan).not.toHaveProperty("supplements");
      const { id: tpl } = await caller.templates.saveFromPlan({ planId: edit.id, name: "Base", includeGuidance: true });
      expect(JSON.stringify(await caller.templates.get({ id: tpl }))).not.toContain("Creatina");
    }));

  it("texto mudado no publicado chega aos rascunhos copiados dele; rascunho com texto próprio só avisa", () =>
    withRollback(async (tx) => {
      const { nutri, patient, caller } = await setup(tx);
      const { id } = await createPlan(tx, patient, nutri.id);
      const { id: untouched } = await caller.plans.edit({ planId: id });
      const { id: own } = await caller.plans.createDraftFrom({ planId: id });
      const ownDoc = (await caller.plans.get({ id: own })).plan;
      await caller.plans.saveDraft({ id: own, revision: 0, title: "Próximo", content: { meals: ownDoc.meals, generalNotes: "Do rascunho" } });
      const unrelated = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });

      await caller.plans.updateNotes({ id, revision: 0, generalNotes: "Nova" });
      await caller.plans.updateNotes({ id, revision: 1, supplements: 'Ômega 3: 1 "cápsula"' });
      const published = await caller.plans.get({ id });
      expect(published.plan).toMatchObject({ generalNotes: "Nova", supplements: 'Ômega 3: 1 "cápsula"' });

      const a = await caller.plans.get({ id: untouched });
      expect(a.plan).toMatchObject({ generalNotes: "Nova", supplements: 'Ômega 3: 1 "cápsula"' });
      expect(a).toMatchObject({ revision: 2, origin: { newerTexts: [] } });
      const b = await caller.plans.get({ id: own });
      expect(b.plan).toMatchObject({ generalNotes: "Do rascunho", supplements: 'Ômega 3: 1 "cápsula"' });
      expect(b.origin).toEqual({ isEdit: false, newerTexts: [{ field: "generalNotes", text: "Nova" }] });
      expect((await caller.plans.get({ id: unrelated.id })).plan.generalNotes).toBe("");

      // Igualar ao publicado encerra o aviso.
      await caller.plans.saveDraft({ id: own, revision: b.revision, title: "Próximo", content: { meals: ownDoc.meals, generalNotes: "Nova" } });
      const same = await caller.plans.get({ id: own });
      expect(same.origin?.newerTexts ?? []).toEqual([]);
      await caller.plans.saveDraft({ id: own, revision: same.revision, title: "Próximo", content: { meals: ownDoc.meals, generalNotes: "Nova!" } });
      expect((await caller.plans.get({ id: own })).origin?.newerTexts ?? []).toEqual([]);

      // Apagar a suplementação tira a chave do documento, no publicado e nas cópias.
      await caller.plans.updateNotes({ id, revision: 2, supplements: "  " });
      expect((await caller.plans.get({ id })).plan).not.toHaveProperty("supplements");
      expect((await caller.plans.get({ id: untouched })).plan).not.toHaveProperty("supplements");

      const bad = { code: "BAD_REQUEST" };
      await expect(caller.plans.updateNotes({ id, revision: 3 })).rejects.toMatchObject(bad);
      await expect(caller.plans.updateNotes({ id, revision: 3, generalNotes: "x", supplements: "y" })).rejects.toMatchObject(bad);
      await expect(caller.plans.updateNotes({ id, revision: 3, supplements: "x".repeat(2001) })).rejects.toMatchObject(bad);
      const events = await tx.select().from(auditEvents).where(eq(auditEvents.resourceId, id));
      expect(JSON.stringify(events)).not.toContain("cápsula");
    }));

  it("rascunho com texto próprio: publicar sem ter visto o texto novo responde CONFLICT", () =>
    withRollback(async (tx) => {
      const { patient, caller } = await setup(tx);
      const { food } = await feijao(tx);
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id, revision: 0, title: "Plano", content: doc([{ foodId: food.id, quantity: 100, grams: 100 }], "Tomar o ferro") });
      await caller.plans.publish({ id, revision: 1 });
      const edit = await caller.plans.edit({ planId: id });
      const { plan } = await caller.plans.get({ id: edit.id });
      await caller.plans.saveDraft({ id: edit.id, revision: 0, title: "Plano", content: { meals: plan.meals, generalNotes: "Ferro 15 mg" } });
      let published = (await caller.plans.get({ id })).revision;
      for (const generalNotes of ["Suspender o ferro", "Suspender o ferro e o zinco"]) {
        const seen = (await caller.plans.get({ id: edit.id })).revision;
        await caller.plans.updateNotes({ id, revision: published++, generalNotes });
        await expect(caller.plans.publish({ id: edit.id, revision: seen })).rejects.toMatchObject({ code: "CONFLICT" });
        expect((await caller.plans.get({ id: edit.id })).origin?.newerTexts).toEqual([{ field: "generalNotes", text: generalNotes }]);
      }
    }));

  it("versão nova publicada: os outros rascunhos copiados da anterior passam a acompanhar os textos dela", () =>
    withRollback(async (tx) => {
      const { nutri, patient, caller } = await setup(tx);
      const { food } = await feijao(tx);
      const { id } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({ id, revision: 0, title: "Plano", content: doc([{ foodId: food.id, quantity: 100, grams: 100 }], "Ferro 15 mg") });
      await caller.plans.publish({ id, revision: 1 });
      const { id: copy } = await caller.plans.createDraftFrom({ planId: id });
      const { id: own } = await caller.plans.createDraftFrom({ planId: id });
      const meals = (await caller.plans.get({ id: own })).plan.meals;
      await caller.plans.saveDraft({ id: own, revision: 0, title: "Próximo", content: { meals, generalNotes: "Do rascunho" } });
      // Cópia para outro paciente não acompanha o plano de origem.
      const other = await createPatient(tx, nutri.id);
      const { id: dup } = await caller.plans.duplicateToPatient({ planId: id, patientId: other.id });
      const dupBefore = (await caller.plans.get({ id: dup })).plan.generalNotes;

      const edit = await caller.plans.edit({ planId: id });
      await caller.plans.saveDraft({ id: edit.id, revision: 0, title: "Plano", content: { meals, generalNotes: "Suspender o ferro" } });
      await caller.plans.publish({ id: edit.id, revision: 1 });
      expect((await caller.plans.get({ id: copy })).plan.generalNotes).toBe("Suspender o ferro");
      expect((await caller.plans.get({ id: own })).origin).toEqual({ isEdit: false, newerTexts: [{ field: "generalNotes", text: "Suspender o ferro" }] });

      const { revision } = await caller.plans.get({ id: edit.id });
      await caller.plans.updateNotes({ id: edit.id, revision, supplements: "Creatina 3 g" });
      expect((await caller.plans.get({ id: copy })).plan.supplements).toBe("Creatina 3 g");
      expect((await caller.plans.get({ id: own })).plan).toMatchObject({ generalNotes: "Do rascunho", supplements: "Creatina 3 g" });
      const { plan: dupPlan } = await caller.plans.get({ id: dup });
      expect(dupPlan.generalNotes).toBe(dupBefore);
      expect(dupPlan).not.toHaveProperty("supplements");
    }));

  it("tirar do ar: vai para o histórico, sem apagar registros nem leitura", () =>
    withRollback(async (tx) => {
      const { nutri, patient, caller } = await setup(tx);
      const { id } = await createPlan(tx, patient, nutri.id);
      const today = todayIn(APP_TIME_ZONE, new Date());
      await tx.insert(schema.checkIns).values({ patientId: patient.id, planId: id, mealId: "m1", mealName: "Café", date: today, status: "followed" });
      await tx.insert(schema.planReads).values({ patientId: patient.id, planId: id });
      const stranger = callerFor(tx, await createNutritionist(tx));
      await expect(stranger.plans.unpublish({ id, revision: 0 })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.plans.unpublish({ id, revision: 5 })).rejects.toMatchObject({ code: "CONFLICT" });

      await caller.plans.unpublish({ id, revision: 0 });
      const list = await caller.plans.listByPatient({ patientId: patient.id });
      expect(list.current).toBeNull();
      expect(list.history).toMatchObject([{ id, status: "arquivado" }]);
      expect(list.history[0]!.firstOpenedAt).not.toBeNull();
      expect(await tx.select().from(schema.checkIns).where(eq(schema.checkIns.planId, id))).toHaveLength(1);
      const events = await tx.select().from(auditEvents).where(eq(auditEvents.resourceId, id));
      expect(events.map((e) => e.action)).toEqual(["plan.unpublished"]);
      await expect(caller.plans.unpublish({ id, revision: 1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));

  it("trigger: no publicado só passam textos e fim; no arquivado, nada", () =>
    withRollback(async (tx) => {
      const { nutri, patient } = await setup(tx);
      const content = cycle("f-1");
      const { id } = await createPlan(tx, patient, nutri.id, { content });
      const write = (values: Partial<typeof plans.$inferInsert>, planId = id) => tx.transaction((sp) => sp.update(plans).set(values).where(eq(plans.id, planId)));
      await write({ content: { ...content, generalNotes: "nova" } });
      await write({ content: { ...content, supplements: "Creatina" } });
      await expect(tx.transaction((sp) => sp.execute(sql`update plans set content = jsonb_set(content, '{supplements}', '5') where id = ${id}`))).rejects.toThrow();
      await write({ content });
      await write({ endsOn: "2027-01-31" });
      await expect(write({ content: { ...content, meals: content.meals.slice(0, 1) } })).rejects.toThrow();
      await expect(write({ content: { ...content, days: content.days!.map((d) => ({ ...d, weekdays: [] })) } })).rejects.toThrow();
      await expect(write({ goal: { ...GOAL, createdAt: "x", inheritedFromGoalId: null, editedInPlan: true } })).rejects.toThrow();
      await expect(tx.transaction((sp) => sp.execute(sql`update plans set content = content - 'generalNotes' where id = ${id}`))).rejects.toThrow();
      await expect(write({ status: "archived", content: { ...content, generalNotes: "junto" } })).rejects.toThrow();
      await expect(write({ status: "archived", content: { ...content, supplements: "junto" } })).rejects.toThrow();
      await write({ status: "archived", archivedAt: new Date() });
      await expect(write({ content: { ...content, generalNotes: "depois" } })).rejects.toThrow();
      await expect(write({ endsOn: null })).rejects.toThrow();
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
      expect((await callerA.templates.list({})).filter((t) => !t.builtIn)).toEqual([]);

      await expect(callerFor(tx, null).plans.get({ id: planA })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));
});
