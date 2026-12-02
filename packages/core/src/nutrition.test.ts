import { describe, expect, it } from "vitest";
import { bmi, bmrKcal, compareToGoal, energyPlan, macroPercents, mergeSums, scaleNutrients, sumNutrients } from "./nutrition";

const arroz = { kcal: 128, proteinG: 2.5, carbsG: 28.1, fatG: 0.2, fiberG: 1.6 };
const semFibra = { kcal: 40, proteinG: 2, carbsG: 7, fatG: 0.5, fiberG: null };

describe("nutrientes", () => {
  it("escala valores de 100 g para a porção e mantém o ausente", () => {
    const n = scaleNutrients(semFibra, 150);
    expect(n.kcal).toBeCloseTo(60);
    expect(n.fiberG).toBeNull();
  });

  it("soma com fibra e lista quem ficou de fora de cada total (total parcial)", () => {
    const s = sumNutrients([
      { name: "Arroz", nutrients: scaleNutrients(arroz, 200) },
      { name: "Legumes", nutrients: scaleNutrients(semFibra, 100) },
    ]);
    expect(s.totals.kcal).toBeCloseTo(296);
    expect(s.totals.fiberG).toBeCloseTo(3.2);
    expect(s.missing.fiberG).toEqual(["Legumes"]);
    expect(s.missing.kcal).toEqual([]);
  });

  it("junta somas sem repetir nomes", () => {
    const a = sumNutrients([{ name: "Legumes", nutrients: semFibra }]);
    const m = mergeSums([a, a]);
    expect(m.totals.kcal).toBe(80);
    expect(m.missing.fiberG).toEqual(["Legumes"]);
  });

  it("compara com a meta usando a faixa de ±5%", () => {
    expect(compareToGoal(2050, 2000).status).toBe("na-faixa");
    expect(compareToGoal(1800, 2000)).toEqual({ diff: -200, pct: -10, status: "abaixo" });
    expect(compareToGoal(5, 0).status).toBe("acima");
  });

  it("calcula % das kcal dos macros e IMC", () => {
    expect(macroPercents({ proteinG: 100, carbsG: 250, fatG: 50 }, 2000)).toEqual({ protein: 20, carbs: 50, fat: 22.5 });
    expect(bmi(70, 1.75)).toBeCloseTo(22.86, 2);
  });
});

describe("TMB e gasto total", () => {
  const mulher = { sex: "F" as const, weightKg: 70, heightM: 1.65, ageYears: 30 };
  const homem = { sex: "M" as const, weightKg: 80, heightM: 1.8, ageYears: 40 };

  it("Mifflin-St Jeor", () => {
    expect(bmrKcal("mifflin", mulher)).toBeCloseTo(1420.25, 3);
    expect(bmrKcal("mifflin", homem)).toBeCloseTo(1730, 3);
  });

  it("Harris-Benedict revisada (1984)", () => {
    expect(bmrKcal("harris1984", mulher)).toBeCloseTo(1476.153, 3);
    expect(bmrKcal("harris1984", homem)).toBeCloseTo(1796.862, 3);
  });

  it("Harris-Benedict original (1919)", () => {
    expect(bmrKcal("harris1919", mulher)).toBeCloseTo(1489.4495, 3);
    expect(bmrKcal("harris1919", homem)).toBeCloseTo(1796.995, 3);
  });

  it("GET = TMB × fator; sugestão = GET + ajuste", () => {
    const e = energyPlan(1420.25, 1.55, -300);
    expect(e.teeKcal).toBeCloseTo(2201.3875, 4);
    expect(e.suggestedKcal).toBeCloseTo(1901.3875, 4);
  });
});
