import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATE_TACO_CODES, DEFAULT_TEMPLATES, defaultTemplateContent, defaultTemplateId, type DefaultTemplate } from "./default-templates";
import { tacoFoodToRow, type TacoFile } from "./taco";

const taco = JSON.parse(readFileSync(new URL("../../data/taco-4a-edicao.json", import.meta.url), "utf8")) as TacoFile;
const foods = new Map(taco.foods.map((f) => [f.code, tacoFoodToRow(f)]));
const ids = new Map(DEFAULT_TEMPLATE_TACO_CODES.map((code) => [code, `food-${code}`]));

const byKey = (key: string) => DEFAULT_TEMPLATES.find((t) => t.key === key)!;
const foodsOf = (t: DefaultTemplate) => t.meals.flatMap((m) => m.items.map(([code]) => foods.get(code)!));

function totals(t: DefaultTemplate) {
  const sum = { kcal: 0, protein: 0 };
  for (const item of defaultTemplateContent(t, ids).meals.flatMap((m) => m.items)) {
    const food = foods.get(Number(item.foodId.slice("food-".length)))!;
    sum.kcal += (food.energyKcal! * item.grams) / 100;
    sum.protein += (food.proteinG! * item.grams) / 100;
  }
  return sum;
}

const ANIMAL = ["Carnes e derivados", "Pescados e frutos do mar", "Leite e derivados", "Ovos e derivados"];
const GLUTEN = /trigo|aveia|cevada|centeio|pão|macarrão|biscoito|bolo|torrada/i;

describe("modelos prontos", () => {
  it("chaves, ids e nomes não se repetem e cabem nos limites", () => {
    expect(new Set(DEFAULT_TEMPLATES.map((t) => defaultTemplateId(t.key))).size).toBe(DEFAULT_TEMPLATES.length);
    expect(new Set(DEFAULT_TEMPLATES.map((t) => t.name)).size).toBe(DEFAULT_TEMPLATES.length);
    for (const t of DEFAULT_TEMPLATES) {
      expect(t.name.length).toBeLessThanOrEqual(80);
      expect(t.description.length, t.key).toBeLessThanOrEqual(140);
    }
  });

  it.each(DEFAULT_TEMPLATES)("$key: alimentos aprovados, medidas existentes e energia a até 5% do nome", (t) => {
    expect(foodsOf(t).every((f) => f?.status === "approved")).toBe(true);
    expect(Math.abs(totals(t).kcal - t.kcal) / t.kcal, `${Math.round(totals(t).kcal)} kcal`).toBeLessThanOrEqual(0.05);
    const times = t.meals.map((m) => m.time);
    expect(times).toEqual([...times].sort());
  });

  it("sem glúten e sem lactose não leva cereal com glúten nem laticínio", () => {
    const list = foodsOf(byKey("sem-gluten-sem-lactose"));
    expect(list.filter((f) => GLUTEN.test(f.name) || f.category === "Leite e derivados").map((f) => f.name)).toEqual([]);
  });

  it("vegano não leva alimento de origem animal", () => {
    // As categorias existem mesmo na TACO: um nome trocado deixaria o teste passar à toa.
    for (const c of ANIMAL) expect([...foods.values()].some((f) => f.category === c), c).toBe(true);
    expect(foodsOf(byKey("vegano")).filter((f) => ANIMAL.includes(f.category!)).map((f) => f.name)).toEqual([]);
  });

  it("os modelos com mais proteína têm de fato mais proteína por caloria que os equilibrados", () => {
    const share = (key: string) => (totals(byKey(key)).protein * 4) / totals(byKey(key)).kcal;
    const balanced = Math.max(...["equilibrado-1500", "equilibrado-1800", "equilibrado-2200"].map(share));
    expect(share("mais-proteina-porcoes-menores")).toBeGreaterThan(balanced);
    expect(share("pessoa-idosa")).toBeGreaterThan(balanced);
  });
});
