import { schema } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createProfile, createUser, hasDb, linkPatient, withRollback } from "../test/harness";

const { foods, templates } = schema;

describe.skipIf(!hasDb)("templates", () => {
  afterAll(closeTestDb);

  it("modelo de versão publicada sai sem os valores congelados; renomear, descrição e excluir", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const caller = callerFor(tx, nutri);
      const patient = await createPatient(tx, nutri.id);
      const [arroz] = await tx.select().from(foods).where(eq(foods.tacoCode, "3")).limit(1);
      const { id: planId } = await caller.plans.create({ patientId: patient.id, source: { kind: "zero" } });
      await caller.plans.saveDraft({
        id: planId,
        revision: 0,
        title: "Plano",
        content: {
          meals: [
            {
              id: "ml-1",
              name: "Almoço",
              time: "12:00",
              items: [{ id: "it-1", foodId: arroz!.id, quantity: 100, measureId: null, grams: 100, substitutions: [] }],
              notes: "Mastigue devagar",
              options: [],
            },
          ],
          generalNotes: "Beba água",
        },
      });
      expect((await caller.plans.publish({ id: planId, revision: 1 })).ok).toBe(true);

      const { id } = await caller.templates.saveFromPlan({ planId, name: " Almoço base ", description: "Simples", includeGuidance: true });
      const tpl = await caller.templates.get({ id });
      expect(tpl).toMatchObject({ kind: "plano", name: "Almoço base", description: "Simples", generalNotes: "Beba água" });
      expect(tpl.meals[0]).toMatchObject({ name: "Almoço", notes: "Mastigue devagar" });
      expect(tpl.meals[0]!.id).not.toBe("ml-1");
      expect(tpl.meals[0]!.items[0]).not.toHaveProperty("snapshot");

      const { id: mealId } = await caller.templates.saveFromMeal({ planId, mealId: "ml-1", name: "Almoço base", includeGuidance: false });
      expect(await caller.templates.get({ id: mealId })).toMatchObject({ kind: "refeicao", generalNotes: "", meals: [{ notes: "" }] });
      await expect(caller.templates.saveFromMeal({ planId, mealId: "ml-x", name: "x", includeGuidance: false })).rejects.toMatchObject({ code: "NOT_FOUND" });

      const own = async (kind?: "refeicao") => (await caller.templates.list({ kind })).filter((t) => !t.builtIn);
      expect((await own("refeicao")).map((t) => t.id)).toEqual([mealId]);
      expect(await own()).toHaveLength(2);

      await caller.templates.rename({ id, name: "Plano base" });
      await caller.templates.updateDescription({ id, description: "" });
      expect(await caller.templates.get({ id })).toMatchObject({ name: "Plano base", description: "" });
      await expect(caller.templates.rename({ id, name: "  " })).rejects.toMatchObject({ code: "BAD_REQUEST" });

      await caller.templates.delete({ id });
      await expect(caller.templates.get({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await caller.plans.get({ id: planId })).plan.status).toBe("publicado");
    }));

  it("modelo do Nutrindo: qualquer conta vê e usa, nenhuma muda nem exclui", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const caller = callerFor(tx, nutri);
      const patient = await createPatient(tx, nutri.id);
      const [arroz] = await tx.select().from(foods).where(eq(foods.tacoCode, "3")).limit(1);
      const meal = {
        id: "ml-1",
        name: "Almoço",
        time: "12:00",
        items: [{ id: "it-1", foodId: arroz!.id, quantity: 100, measureId: null, grams: 100, substitutions: [] }],
        notes: "",
        options: [],
      };
      const [ready, readyMeal] = await tx
        .insert(templates)
        .values([
          { nutritionistId: null, kind: "plan", name: "Pronto de teste", content: { meals: [meal], generalNotes: "Beba água" } },
          { nutritionistId: null, kind: "meal", name: "Refeição pronta de teste", content: { meals: [meal], generalNotes: "" } },
        ])
        .returning({ id: templates.id });
      const id = ready!.id;

      // Cria rascunho com a cópia; o título não leva o nome do modelo, que o paciente leria.
      const { id: planId } = await caller.plans.create({ patientId: patient.id, source: { kind: "modelo", templateId: id } });
      const { plan } = await caller.plans.get({ id: planId });
      expect(plan).toMatchObject({ title: "Novo plano", generalNotes: "Beba água", basedOn: { kind: "modelo", name: "Pronto de teste" } });
      expect(plan.meals).toHaveLength(1);
      await caller.plans.applyMealTemplate({ id: planId, revision: 0, templateId: readyMeal!.id });
      expect((await caller.plans.get({ id: planId })).plan.meals).toHaveLength(2);

      // Os próprios vêm antes dos prontos.
      const { id: own } = await caller.templates.saveFromPlan({ planId, name: "Zelo", includeGuidance: true });
      const list = await caller.templates.list({ kind: "plano" });
      expect(list[0]).toMatchObject({ id: own, builtIn: false });
      expect(list.find((t) => t.id === id)).toMatchObject({ builtIn: true });
      expect(await caller.templates.get({ id })).toMatchObject({ name: "Pronto de teste", builtIn: true });

      const notFound = { code: "NOT_FOUND" };
      await expect(caller.templates.rename({ id, name: "Meu" })).rejects.toMatchObject(notFound);
      await expect(caller.templates.updateDescription({ id, description: "x" })).rejects.toMatchObject(notFound);
      await expect(caller.templates.delete({ id })).rejects.toMatchObject(notFound);
      expect(await caller.templates.get({ id })).toMatchObject({ name: "Pronto de teste", description: "" });
    }));

  it("paciente e anônimo não chamam", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      await linkPatient(tx, await createPatient(tx, nutri.id), user);
      await expect(callerFor(tx, user).templates.list({})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, null).templates.list({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));
});
