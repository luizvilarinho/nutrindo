import { describe, expect, it } from "vitest";
import { kcalFromMacros, roundMacros, scaleMacros, sumMacros } from "./nutrition";

// Arroz branco cozido (aprox. TACO), por 100 g
const arroz = { kcal: 128, proteinG: 2.5, carbsG: 28.1, fatG: 0.2 };

describe("nutrition", () => {
  it("escala valores de 100 g para a porção", () => {
    expect(roundMacros(scaleMacros(arroz, 150))).toEqual({
      kcal: 192,
      proteinG: 3.8,
      carbsG: 42.2,
      fatG: 0.3,
    });
  });

  it("rejeita quantidade negativa", () => {
    expect(() => scaleMacros(arroz, -1)).toThrow(RangeError);
  });

  it("soma itens", () => {
    expect(sumMacros([arroz, arroz]).kcal).toBe(256);
    expect(sumMacros([])).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });

  it("estima kcal pelos fatores de Atwater", () => {
    expect(kcalFromMacros({ proteinG: 10, carbsG: 10, fatG: 10 })).toBe(170);
  });
});
