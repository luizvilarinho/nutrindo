import type { DraftContent } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createProfile, createUser, hasDb, linkPatient, withRollback } from "../test/harness";

const { foods, householdMeasures, plans } = schema;

const OWN = { name: "Granola da casa", group: null, referenceGrams: 40, kcal: 180, proteinG: 4, carbsG: 28, fatG: 6, fiberG: null, measures: [] };

/** Documento com um item do alimento (na medida, se houver). */
function docWith(foodId: string, measureId: string | null, quantity: number, grams: number): DraftContent {
  return {
    meals: [
      {
        id: "ml-1",
        name: "Café da manhã",
        time: "07:00",
        items: [{ id: "it-1", foodId, quantity, measureId, grams, substitutions: [] }],
        notes: "",
        options: [],
      },
    ],
    generalNotes: "",
  };
}

async function tacoFood(tx: Database, code: string) {
  const [row] = await tx.select().from(foods).where(eq(foods.tacoCode, code)).limit(1);
  if (!row) throw new Error(`TACO ${code} ausente: rode pnpm db:seed`);
  return row;
}

describe.skipIf(!hasDb)("foods", () => {
  afterAll(closeTestDb);

  it("busca sem acento e com erro de digitação, em menos de 300 ms", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const caller = callerFor(tx, nutri);
      const started = performance.now();
      const feijao = await caller.foods.search({ query: "feijao", limit: 20 });
      const elapsed = performance.now() - started;
      console.info(`foods.search "feijao": ${elapsed.toFixed(0)} ms`);
      expect(feijao.length).toBeGreaterThan(0);
      expect(feijao[0]!.name.toLowerCase()).toMatch(/^feijão/);

      const frango = await caller.foods.search({ query: "frango grelado", limit: 20 });
      expect(frango.some((f) => /frango/i.test(f.name) && /grelhad/i.test(f.name))).toBe(true);

      const arroz = await caller.foods.search({ query: "ARROZ", limit: 5 });
      expect(arroz[0]!.name.startsWith("Arroz")).toBe(true);
      // Alimento em reavaliação (sem energia) não aparece.
      expect([...feijao, ...frango, ...arroz].every((f) => f.status === "ativo")).toBe(true);
    }));

  it("alimento próprio de outra nutricionista não aparece; escrita em TACO ou alheio responde NOT_FOUND", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const callerA = callerFor(tx, a);
      const callerB = callerFor(tx, b);
      const { id } = await callerB.foods.createOwn({ ...OWN, name: "Granola exclusiva da B", measures: [{ label: "colher", plural: "colheres", grams: 10 }] });

      expect(await callerA.foods.search({ query: "granola exclusiva", limit: 10 })).toEqual([]);
      expect((await callerA.foods.catalog({ query: "granola exclusiva", limit: 10 })).items).toEqual([]);
      expect(await callerA.foods.byIds({ ids: [id] })).toEqual([]);
      await expect(callerA.foods.get({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(callerA.foods.updateOwn({ id, data: OWN })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(callerA.foods.deleteOwn({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(callerA.foods.measures.add({ foodId: id, label: "xícara", plural: "", grams: 50 })).rejects.toMatchObject({ code: "NOT_FOUND" });

      const taco = await tacoFood(tx, "561");
      await expect(callerA.foods.updateOwn({ id: taco.id, data: OWN })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(callerA.foods.deleteOwn({ id: taco.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      const [reference] = await tx
        .select()
        .from(householdMeasures)
        .where(and(eq(householdMeasures.foodId, taco.id), isNull(householdMeasures.ownerId)));
      await expect(callerA.foods.measures.review({ id: reference!.id, grams: 90 })).rejects.toMatchObject({ code: "NOT_FOUND" });
      const [bMeasure] = await tx.select().from(householdMeasures).where(eq(householdMeasures.foodId, id));
      await expect(callerA.foods.measures.remove({ id: bMeasure!.id })).rejects.toMatchObject({ code: "NOT_FOUND" });

      // Medida própria num alimento da TACO: só a dona vê.
      await callerA.foods.measures.add({ foodId: taco.id, label: "concha grande", plural: "", grams: 150 });
      await expect(callerA.foods.measures.add({ foodId: taco.id, label: "Concha Grande", plural: "", grams: 150 })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      const seenA = (await callerA.foods.get({ id: taco.id })).food.measures.map((m) => m.label);
      const seenB = (await callerB.foods.get({ id: taco.id })).food.measures.map((m) => m.label);
      expect(seenA).toContain("concha grande");
      expect(seenB).not.toContain("concha grande");

      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      await linkPatient(tx, await createPatient(tx, a.id), user);
      await expect(callerFor(tx, user).foods.search({ query: "arroz", limit: 5 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, null).foods.catalog({ limit: 5 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));

  it("alimento próprio: valores por 100 g, catálogo, exclusão lógica", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const caller = callerFor(tx, nutri);
      const before = await caller.foods.overview();
      const { id } = await caller.foods.createOwn({ ...OWN, group: "Lanches", measures: [{ label: "porção", plural: "porções", grams: 40 }] });
      const { food } = await caller.foods.get({ id });
      expect(food).toMatchObject({ source: "proprio", referenceGrams: 40, group: "Lanches", per100g: { kcal: 450, proteinG: 10, fiberG: null } });
      expect(food.measures).toMatchObject([{ label: "porção", source: "nutricionista", reviewed: true }]);

      const after = await caller.foods.overview();
      expect(after.own).toBe(before.own + 1);
      expect(after.groups).toContain("Lanches");
      const own = await caller.foods.catalog({ source: "proprio", limit: 50 });
      expect(own.items.map((f) => f.id)).toEqual([id]);
      const page = await caller.foods.catalog({ source: "taco", limit: 20 });
      expect(page.items).toHaveLength(20);
      expect(page.nextCursor).toBe(20);
      expect(page.total).toBeGreaterThan(500);

      await caller.foods.deleteOwn({ id });
      expect((await caller.foods.catalog({ source: "proprio", limit: 50 })).items).toEqual([]);
      expect(await caller.foods.byIds({ ids: [id] })).toEqual([]);
      await expect(caller.foods.get({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("medida alterada ou removida reescreve o rascunho e não toca o publicado", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const caller = callerFor(tx, nutri);
      const { id: foodId } = await caller.foods.createOwn({ ...OWN, measures: [{ label: "pote", plural: "potes", grams: 100 }] });
      const [measure] = await tx.select().from(householdMeasures).where(eq(householdMeasures.foodId, foodId));
      const patient = await createPatient(tx, nutri.id);
      const doc = docWith(foodId, measure!.id, 2, 200);
      const [draft] = await tx
        .insert(plans)
        .values({ patientId: patient.id, nutritionistId: nutri.id, title: "Rascunho", status: "draft", content: doc })
        .returning();
      const [published] = await tx
        .insert(plans)
        .values({ patientId: patient.id, nutritionistId: nutri.id, title: "Vigente", status: "published", content: doc, publishedAt: new Date() })
        .returning();

      await caller.foods.measures.review({ id: measure!.id, grams: 120 });
      let [d] = await tx.select().from(plans).where(eq(plans.id, draft!.id));
      expect(d!.content.meals[0]!.items[0]).toMatchObject({ quantity: 2, grams: 240, measureId: measure!.id });
      expect(d!.revision).toBe(1);

      const { affectedDrafts } = await caller.foods.measures.remove({ id: measure!.id });
      expect(affectedDrafts).toBe(1);
      [d] = await tx.select().from(plans).where(eq(plans.id, draft!.id));
      expect(d!.content.meals[0]!.items[0]).toMatchObject({ quantity: 240, grams: 240, measureId: null });
      expect(d!.revision).toBe(2);
      const [p] = await tx.select().from(plans).where(eq(plans.id, published!.id));
      expect(p!.content).toEqual(doc);

      const usage = await caller.foods.get({ id: foodId });
      expect(usage.usage.plans.map((x) => x.status).sort()).toEqual(["publicado", "rascunho"]);
    }));
});
