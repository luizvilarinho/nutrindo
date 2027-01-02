import { describe, expect, it } from "vitest";
import { freezeMeals, planGoalStatus, planSummary, publishChecks, resolveDays, resolveMeals, validateForPublish, weekAverage } from "./plan";
import { arroz, aveia, foodMap, item, legumes, meal, ovo, plan } from "./test-fixtures";

const foods = foodMap(arroz, ovo, aveia, legumes);
const goal = {
  kcal: 2000,
  proteinG: null,
  carbsG: null,
  fatG: null,
  fiberG: null,
  macroInputMode: "g" as const,
  referenceWeightKg: null,
  source: "manual" as const,
  createdAt: "2026-11-01T12:00:00.000Z",
  inheritedFromGoalId: "goal-1",
  editedInPlan: false,
};

describe("resolver e somar", () => {
  it("texto amigável com medida caseira e total do dia só com a opção principal", () => {
    const m = meal("ml-1", [item("it-1", ovo, 100, "m-ovo", 2), item("it-2", arroz, 50)]);
    m.options = [{ id: "op-1", items: [item("it-3", arroz, 500)], notes: "" }];
    const r = resolveMeals(foods, [m]);
    expect(r.meals[0]!.items[0]!.friendlyText).toBe("2 ovos cozidos");
    expect(r.meals[0]!.items[1]!.friendlyText).toBe("50 g de arroz");
    expect(r.totals.totals.kcal).toBeCloseTo(146 * 1 + 64);
    expect(r.meals[0]!.options[0]!.label).toBe("Opção 2");
  });
});

describe("validateForPublish", () => {
  it("bloqueia plano sem refeições", () => {
    expect(validateForPublish(foods, plan([])).errors).toEqual(["O plano não tem refeições."]);
  });

  it("bloqueia refeição vazia, quantidade inválida e alimento removido", () => {
    const removed = { id: "it-x", foodId: "f-removido", quantity: 100, measureId: null, grams: 100, substitutions: [] };
    const p = plan([meal("ml-1", [], "08:00", "Café"), meal("ml-2", [item("it-1", arroz, 0), removed], "12:00", "Almoço")]);
    const { errors } = validateForPublish(foods, p);
    expect(errors).toContain('A refeição "Café" não tem alimentos.');
    expect(errors).toContain('Quantidade inválida em "Arroz, tipo 1, cozido" (Almoço).');
    expect(errors).toContain("Troque ou remova os itens de alimento excluído do catálogo (Almoço).");
  });

  it("avisa medida não conferida e total parcial, sem bloquear", () => {
    const p = plan([meal("ml-1", [item("it-1", aveia, 20, "m-aveia", 2), item("it-2", legumes, 100)])]);
    const { errors, warnings } = validateForPublish(foods, p);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      "Totais parciais: Legumes no vapor sem todos os nutrientes informados.",
      "Medidas caseiras ainda não conferidas: colher de sopa de Aveia, flocos, crua.",
    ]);
  });

  it("acrescenta os avisos da meta", () => {
    const p = plan([meal("ml-1", [item("it-1", arroz, 500)])]);
    expect(publishChecks(foods, p).warnings).toEqual(["Este plano não tem meta."]);
    expect(publishChecks(foods, { ...p, goal }).warnings).toEqual(["Energia 68% abaixo da meta (−1.360 kcal)."]);
    expect(publishChecks(foods, { ...p, goal: { ...goal, kcal: 640 } }).warnings).toEqual([]);
  });
});

describe("publicar com dietas por dia", () => {
  const inDay = (dayId: string, m: ReturnType<typeof meal>) => ({ ...m, dayId });
  const twoDiets = plan([inDay("a", meal("ml-1", [item("it-1", arroz, 1000)], "12:00", "Almoço")), inDay("b", meal("ml-2", [item("it-2", arroz, 1600)], "12:00", "Almoço"))], {
    days: [
      { id: "a", name: "Proteica", weekdays: [0, 1, 3, 4] },
      { id: "b", name: "Carboidrato", weekdays: [2, 5] },
    ],
  });

  it("dia livre só avisa, e a meta é conferida por dieta", () => {
    const check = publishChecks(foods, { ...twoDiets, goal });
    expect(check.errors).toEqual([]);
    expect(check.warnings).toEqual([
      "Sem dieta em: domingo. O paciente não vê refeições nesse dia.",
      '"Proteica": energia 36% abaixo da meta (−720 kcal).',
    ]);
  });

  it("bloqueia dieta sem nome, sem dia e sem refeições, e diz onde corrigir", () => {
    const bad = {
      ...twoDiets,
      days: [{ id: "a", name: " ", weekdays: [0] }, { id: "b", name: "Carboidrato", weekdays: [] }, { id: "c", name: "Livre", weekdays: [6] }],
      meals: [inDay("a", meal("ml-1", [item("it-1", arroz, 0)], "12:00", "Almoço")), inDay("b", meal("ml-2", [], "12:00", "Almoço"))],
    };
    const { errors, targets } = validateForPublish(foods, bad);
    expect(errors).toEqual([
      "Dê um nome a cada dieta.",
      'Quantidade inválida em "Arroz, tipo 1, cozido" (Almoço, Dieta 1).',
      'A dieta "Carboidrato" não tem dia da semana.',
      'A refeição "Almoço" (Carboidrato) não tem alimentos.',
      'A dieta "Livre" não tem refeições.',
    ]);
    expect(targets[errors[1]!]).toEqual({ dayId: "a", mealId: "ml-1" });
    expect(targets[errors[2]!]).toEqual({ dayId: "b" });
  });

  it("total de cada dieta e média ponderada pelos dias", () => {
    const days = resolveDays(foods, twoDiets);
    expect(days.map((d) => Math.round(d.plan.totals.totals.kcal))).toEqual([1280, 2048]);
    expect(weekAverage(days)!.totals.kcal).toBeCloseTo((1280 * 4 + 2048 * 2) / 6);
    expect(weekAverage(days.map((d) => ({ ...d, weekdays: [] })))).toBeNull();
  });
});

describe("texto da medida", () => {
  it("meia unidade fica no singular; acima de 1, no plural", () => {
    const text = (quantity: number) => resolveMeals(foods, [meal("ml-1", [item("it-1", ovo, quantity * 50, "m-ovo", quantity)])]).meals[0]!.items[0]!;
    expect(text(0.5)).toMatchObject({ measureText: "0,5 unidade", friendlyText: "0,5 ovo cozido" });
    expect(text(1).measureText).toBe("1 unidade");
    expect(text(1.5)).toMatchObject({ measureText: "1,5 unidades", friendlyText: "1,5 ovos cozidos" });
  });
});

describe("freezeMeals", () => {
  it("guarda nome e valores da época: mudar o alimento depois não muda a versão publicada", () => {
    const frozen = freezeMeals(foods, [meal("ml-1", [item("it-1", ovo, 100, "m-ovo", 2)])]);
    const snap = frozen[0]!.items[0]!.snapshot;
    expect(snap).toMatchObject({ name: ovo.name, friendlyPlural: "ovos cozidos", per100g: { kcal: 146 }, measure: { id: "m-ovo", grams: 50 } });
    const changed = foodMap({ ...ovo, name: "Outro nome", per100g: { ...ovo.per100g, kcal: 999 }, measures: [] });
    const r = resolveMeals(changed, frozen);
    expect(r.meals[0]!.items[0]!.name).toBe(ovo.name);
    expect(r.totals.totals.kcal).toBeCloseTo(146);
    expect(r.meals[0]!.items[0]!.measureText).toBe("2 unidades");
  });

  it("item de alimento que não existe fica como está", () => {
    const missing = { id: "it-x", foodId: "f-removido", quantity: 1, measureId: null, grams: 1, substitutions: [] };
    expect(freezeMeals(foods, [meal("ml-1", [missing])])[0]!.items[0]).toEqual(missing);
  });
});

describe("resumo e meta do plano", () => {
  it("listStatus: não lido, publicado, rascunho e sem plano", () => {
    const pub = plan([], { id: "a", status: "publicado", publishedAt: "2026-11-20T12:00:00.000Z" });
    const draft = plan([], { id: "b", status: "rascunho" });
    expect(planSummary([pub, draft]).listStatus).toBe("nao-lido");
    expect(planSummary([{ ...pub, firstOpenedAt: "2026-11-21T12:00:00.000Z" }]).listStatus).toBe("publicado");
    expect(planSummary([draft]).listStatus).toBe("rascunho");
    expect(planSummary([]).listStatus).toBe("sem-plano");
  });

  it("situação da meta", () => {
    expect(planGoalStatus({ goal: null }, null)).toBe("sem-meta");
    expect(planGoalStatus({ goal: { ...goal, editedInPlan: true } }, { id: "goal-2" })).toBe("propria");
    expect(planGoalStatus({ goal }, { id: "goal-1" })).toBe("atual");
    expect(planGoalStatus({ goal }, { id: "goal-2" })).toBe("desatualizada");
  });
});
