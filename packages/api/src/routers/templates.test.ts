import { schema } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createProfile, createUser, hasDb, linkPatient, withRollback } from "../test/harness";

const { foods } = schema;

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

      expect((await caller.templates.list({ kind: "refeicao" })).map((t) => t.id)).toEqual([mealId]);
      expect(await caller.templates.list({})).toHaveLength(2);

      await caller.templates.rename({ id, name: "Plano base" });
      await caller.templates.updateDescription({ id, description: "" });
      expect(await caller.templates.get({ id })).toMatchObject({ name: "Plano base", description: "" });
      await expect(caller.templates.rename({ id, name: "  " })).rejects.toMatchObject({ code: "BAD_REQUEST" });

      await caller.templates.delete({ id });
      await expect(caller.templates.get({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await caller.plans.get({ id: planId })).plan.status).toBe("publicado");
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
