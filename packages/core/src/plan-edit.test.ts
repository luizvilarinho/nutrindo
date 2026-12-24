import { describe, expect, it } from "vitest";
import {
  addBlankMeal,
  addBlankOption,
  addDay,
  addItem,
  addStandardMeals,
  addSubstitution,
  cloneMeals,
  committedQuantity,
  createItem,
  createSubstitution,
  duplicateItem,
  duplicateMeal,
  duplicateMealOption,
  duplicateOption,
  insertMeals,
  isSortedByTime,
  mealFoodIds,
  moveItem,
  moveMeal,
  moveOption,
  parseQuantity,
  promoteMealOption,
  promoteSubstitution,
  removeDay,
  removeItem,
  removeMeal,
  removeOption,
  removeSubstitution,
  renameDay,
  sortMealsByTime,
  toggleWeekday,
  withQuantity,
  withUnit,
} from "./plan-edit";
import { contentOf, hasCoherentDays, mealsOfDay } from "./plan-days";
import { arroz, item, meal, ovo, plan } from "./test-fixtures";

const base = () => plan([meal("ml-1", [item("it-1", arroz, 100), item("it-2", ovo, 50, "m-ovo", 1)], "08:00"), meal("ml-2", [], "12:00")]);

describe("refeições", () => {
  it("adiciona em branco com horário 3 h depois da última e as 4 padrão", () => {
    const { plan: p, mealId } = addBlankMeal(base());
    expect(p.meals.at(-1)).toMatchObject({ id: mealId, name: "Nova refeição", time: "15:00" });
    expect(addStandardMeals(plan([])).meals.map((m) => m.name)).toEqual(["Café da manhã", "Almoço", "Lanche da tarde", "Jantar"]);
  });

  it("move, duplica e remove", () => {
    expect(moveMeal(base(), "ml-2", -1).meals.map((m) => m.id)).toEqual(["ml-2", "ml-1"]);
    expect(moveMeal(base(), "ml-1", -1).meals.map((m) => m.id)).toEqual(["ml-1", "ml-2"]);
    const dup = duplicateMeal(base(), "ml-1");
    expect(dup.meals).toHaveLength(3);
    expect(dup.meals[1]!.name).toBe("Refeição ml-1 (cópia)");
    expect(dup.meals[1]!.id).not.toBe("ml-1");
    expect(dup.meals[1]!.items[0]!.id).not.toBe("it-1");
    expect(removeMeal(base(), "ml-1").meals.map((m) => m.id)).toEqual(["ml-2"]);
  });

  it("cópia de refeições tira o snapshot e, se pedido, as orientações", () => {
    const m = { ...meal("ml-1", [{ ...item("it-1", arroz, 100), snapshot: { name: "x", source: "taco" as const, per100g: arroz.per100g } }]), notes: "Beber água" };
    const [copy] = cloneMeals([m], false);
    expect(copy!.items[0]!.snapshot).toBeUndefined();
    expect(copy!.notes).toBe("");
  });
});

describe("itens e substituições", () => {
  it("adiciona com a primeira medida conferida e remove", () => {
    const novo = createItem(ovo);
    expect(novo).toMatchObject({ foodId: "f-ovo", quantity: 1, measureId: "m-ovo", grams: 50 });
    const p = addItem(base(), "ml-2", null, novo);
    expect(p.meals[1]!.items).toHaveLength(1);
    expect(removeItem(p, "ml-2", null, novo.id).meals[1]!.items).toHaveLength(0);
  });

  it("move e duplica item", () => {
    expect(moveItem(base(), "ml-1", "it-2", -1).meals[0]!.items.map((i) => i.id)).toEqual(["it-2", "it-1"]);
    const dup = duplicateItem(base(), "ml-1", "it-1");
    expect(dup.meals[0]!.items.map((i) => i.foodId)).toEqual(["f-arroz", "f-arroz", "f-ovo"]);
  });

  it("substituição com as kcal do principal; tornar principal troca os dois", () => {
    const sub = createSubstitution(ovo, 146);
    expect(sub).toMatchObject({ measureId: "m-ovo", quantity: 2, grams: 100 });
    const path = { mealId: "ml-1", optionId: null, itemId: "it-1" };
    const p = addSubstitution(base(), path, sub);
    const promoted = promoteSubstitution(p, { ...path, subId: sub.id });
    const it1 = promoted.meals[0]!.items[0]!;
    expect(it1.id).toBe("it-1");
    expect(it1.foodId).toBe("f-ovo");
    expect(it1.substitutions[0]).toMatchObject({ id: sub.id, foodId: "f-arroz", grams: 100 });
    expect(removeSubstitution(p, { ...path, subId: sub.id }).meals[0]!.items[0]!.substitutions).toEqual([]);
  });

  it("quantidade e unidade", () => {
    expect(parseQuantity("1 1/2")).toBe(1.5);
    expect(parseQuantity("1,5")).toBe(1.5);
    expect(committedQuantity("abc")).toBe(0);
    const row = item("it-1", ovo, 50, "m-ovo", 1);
    expect(withQuantity(row, ovo, 3)).toMatchObject({ quantity: 3, grams: 150 });
    expect(withUnit(row, ovo, null)).toMatchObject({ measureId: null, quantity: 50, grams: 50 });
  });
});

describe("opções da refeição", () => {
  it("duplicar a Opção 1, tornar principal, duplicar, mover e remover opção", () => {
    let p = duplicateMealOption(base(), "ml-1");
    const opt = p.meals[0]!.options[0]!;
    expect(opt.items.map((i) => i.foodId)).toEqual(["f-arroz", "f-ovo"]);
    p = removeItem(p, "ml-1", opt.id, opt.items[0]!.id);
    p = promoteMealOption(p, "ml-1", opt.id);
    expect(p.meals[0]!.items.map((i) => i.foodId)).toEqual(["f-ovo"]);
    expect(p.meals[0]!.options[0]!.items.map((i) => i.foodId)).toEqual(["f-arroz", "f-ovo"]);

    const { plan: withBlank, optionId } = addBlankOption(p, "ml-1");
    const dup = duplicateOption(withBlank, "ml-1", opt.id);
    expect(dup.meals[0]!.options).toHaveLength(3);
    const moved = moveOption(dup, "ml-1", optionId, -1);
    expect(moved.meals[0]!.options.at(-2)!.id).toBe(optionId);
    expect(removeOption(moved, "ml-1", optionId).meals[0]!.options).toHaveLength(2);
  });

  it("mealFoodIds junta itens, substituições e opções sem repetir", () => {
    let p = addSubstitution(base(), { mealId: "ml-1", optionId: null, itemId: "it-1" }, createSubstitution(ovo, null));
    const { plan: withOption, optionId } = addBlankOption(p, "ml-1");
    p = addItem(withOption, "ml-1", optionId, createItem(arroz));
    expect(mealFoodIds(p.meals).sort()).toEqual([arroz.id, ovo.id].sort());
  });
});

describe("dietas por dia", () => {
  const two = () => addDay(base(), { copyFrom: null });

  it("a primeira dieta continua valendo todos os dias e a nova começa sem dia", () => {
    const { plan: p, dayId } = addDay(base());
    expect(p.days).toMatchObject([{ name: "Dieta 1", weekdays: [0, 1, 2, 3, 4, 5, 6] }, { id: dayId, name: "Dieta 2", weekdays: [] }]);
    expect(mealsOfDay(p, p.days![0]!.id).map((m) => m.id)).toEqual(["ml-1", "ml-2"]);
    expect(mealsOfDay(p, dayId)).toEqual([]);
    expect(hasCoherentDays(p)).toBe(true);
  });

  it("duplica com ids novos e nome livre", () => {
    const { plan: p, dayId } = two();
    const copy = mealsOfDay(p, dayId);
    expect(copy.map((m) => m.name)).toEqual(["Refeição ml-1", "Refeição ml-2"]);
    expect(new Set(p.meals.map((m) => m.id)).size).toBe(4);
    const third = addDay(renameDay(p, p.days![0]!.id, "Proteica"), { copyFrom: dayId });
    expect(third.plan.days!.map((d) => d.name)).toEqual(["Proteica", "Dieta 2", "Dieta 1"]);
    expect(mealsOfDay(third.plan, third.dayId)).toHaveLength(2);
    expect(hasCoherentDays(third.plan)).toBe(true);
  });

  it("no máximo 7 dietas", () => {
    let p = base();
    for (let i = 0; i < 9; i++) p = addDay(p).plan;
    expect(p.days).toHaveLength(7);
  });

  it("um dia da semana só fica em uma dieta; tocar de novo desmarca", () => {
    const { plan: p, dayId } = two();
    const moved = toggleWeekday(toggleWeekday(p, dayId, 5), dayId, 2);
    expect(moved.days!.map((d) => d.weekdays)).toEqual([[0, 1, 3, 4, 6], [2, 5]]);
    expect(toggleWeekday(moved, dayId, 2).days!.map((d) => d.weekdays)).toEqual([[0, 1, 3, 4, 6], [5]]);
  });

  it("excluir até sobrar uma volta ao formato de dieta única", () => {
    const { plan: p, dayId } = two();
    const one = removeDay(p, dayId);
    expect(contentOf(one)).toEqual(contentOf(base()));
    expect(contentOf(one)).not.toHaveProperty("days");
    expect(one.meals.every((m) => !("dayId" in m))).toBe(true);
  });

  it("mover, ordenar e adicionar ficam dentro da dieta, mesmo com as refeições intercaladas", () => {
    const { plan: p, dayId } = two();
    const [a, b] = p.meals.filter((m) => m.dayId === dayId);
    const [x, y] = p.meals.filter((m) => m.dayId !== dayId);
    const mixed = { ...p, meals: [x!, { ...a!, time: "20:00" }, y!, b!] };
    expect(isSortedByTime(mixed, dayId)).toBe(false);
    expect(isSortedByTime(mixed, x!.dayId)).toBe(true);
    expect(moveMeal(mixed, b!.id, -1).meals.map((m) => m.id)).toEqual([x!.id, b!.id, y!.id, a!.id]);
    expect(moveMeal(mixed, a!.id, -1).meals.map((m) => m.id)).toEqual(mixed.meals.map((m) => m.id));
    expect(sortMealsByTime(mixed, dayId).meals.map((m) => m.id)).toEqual([x!.id, b!.id, y!.id, a!.id]);
    const added = addBlankMeal(mixed, dayId);
    expect(added.plan.meals.at(-1)).toMatchObject({ id: added.mealId, dayId, time: "23:00" });
    expect(mealsOfDay(addStandardMeals(mixed, dayId), dayId)).toHaveLength(6);
  });

  it("refeição de modelo entra com a dieta de destino, não a de origem", () => {
    const { plan: p, dayId } = two();
    const source = [{ ...meal("tpl", [item("it-9", arroz, 10)]), dayId: "outra" }];
    const inserted = insertMeals(p, source, dayId);
    expect(inserted.plan.meals.at(-1)).toMatchObject({ id: inserted.mealIds[0], dayId });
    expect(insertMeals(base(), source).plan.meals.at(-1)).not.toHaveProperty("dayId");
  });
});
