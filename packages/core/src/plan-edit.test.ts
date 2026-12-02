import { describe, expect, it } from "vitest";
import {
  addBlankMeal,
  addBlankOption,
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
  mealFoodIds,
  moveItem,
  moveMeal,
  moveOption,
  parseQuantity,
  promoteMealOption,
  promoteSubstitution,
  removeItem,
  removeMeal,
  removeOption,
  removeSubstitution,
  withQuantity,
  withUnit,
} from "./plan-edit";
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
