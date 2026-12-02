import { describe, expect, it } from "vitest";
import { draftContentSchema, goalValuesSchema, planContentSchema, templateContentSchema } from "./plan-document";
import { arroz, item, meal } from "./test-fixtures";

const doc = (meals = [meal("ml-1", [item("it-1", arroz, 100)], "08:00")], generalNotes = "") => ({ meals, generalNotes });

describe("documento do plano", () => {
  it("aceita um plano válido", () => {
    expect(planContentSchema.safeParse(doc()).success).toBe(true);
  });

  it("limita refeições, itens, substituições, opções e textos", () => {
    const many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
    expect(planContentSchema.safeParse(doc(many(13, (i) => meal(`ml-${i}`, []))))).toMatchObject({ success: false });
    expect(planContentSchema.safeParse(doc([meal("ml-1", many(41, (i) => item(`it-${i}`, arroz, 10)))]))).toMatchObject({ success: false });
    const withSubs = { ...item("it-1", arroz, 10), substitutions: many(11, (i) => item(`s-${i}`, arroz, 10)) };
    expect(planContentSchema.safeParse(doc([meal("ml-1", [withSubs])]))).toMatchObject({ success: false });
    const withOptions = { ...meal("ml-1", []), options: many(5, (i) => ({ id: `op-${i}`, items: [], notes: "" })) };
    expect(planContentSchema.safeParse(doc([withOptions]))).toMatchObject({ success: false });
    expect(planContentSchema.safeParse(doc([{ ...meal("ml-1", []), name: "x".repeat(81) }]))).toMatchObject({ success: false });
    expect(planContentSchema.safeParse(doc([{ ...meal("ml-1", []), notes: "x".repeat(2001) }]))).toMatchObject({ success: false });
    expect(planContentSchema.safeParse(doc(undefined, "x".repeat(5001)))).toMatchObject({ success: false });
    expect(planContentSchema.safeParse(doc([meal("ml-1", [], "25:00")]))).toMatchObject({ success: false });
  });

  it("quantidade: > 0 e ≤ 5.000 na versão publicada; o rascunho aceita 0 e mais de 5.000 (o construtor grava o que foi digitado)", () => {
    expect(planContentSchema.safeParse(doc([meal("ml-1", [item("it-1", arroz, 0)])])).success).toBe(false);
    expect(planContentSchema.safeParse(doc([meal("ml-1", [item("it-1", arroz, 5001)])])).success).toBe(false);
    expect(draftContentSchema.safeParse(doc([meal("ml-1", [item("it-1", arroz, 0)])])).success).toBe(true);
    expect(draftContentSchema.safeParse(doc([meal("ml-1", [item("it-1", arroz, -1)])])).success).toBe(false);
    expect(draftContentSchema.safeParse(doc([meal("ml-1", [item("it-1", arroz, 6000)])])).success).toBe(true);
  });

  it("rascunho e modelo descartam o snapshot", () => {
    const frozen = { ...item("it-1", arroz, 100), snapshot: { name: arroz.name, source: "taco" as const, per100g: arroz.per100g } };
    const published = planContentSchema.parse(doc([meal("ml-1", [frozen])]));
    expect(published.meals[0]!.items[0]).toHaveProperty("snapshot");
    const draft = draftContentSchema.parse(doc([meal("ml-1", [frozen])]));
    expect(draft.meals[0]!.items[0]).not.toHaveProperty("snapshot");
    expect(templateContentSchema).toBe(draftContentSchema);
  });

  it("meta", () => {
    const goal = { kcal: 1800, proteinG: 120, carbsG: null, fatG: null, fiberG: 25, macroInputMode: "g", referenceWeightKg: null, source: "manual" };
    expect(goalValuesSchema.safeParse(goal).success).toBe(true);
    expect(goalValuesSchema.safeParse({ ...goal, kcal: 100 }).success).toBe(false);
  });
});
