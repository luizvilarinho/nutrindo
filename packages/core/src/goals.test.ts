import { describe, expect, it } from "vitest";
import { EMPTY_MACROS, editMacro, formulaInputs, fromGrams, goalWeight, macroPctSum, macrosForKcal, macrosFromGoal, suggestedMacros } from "./goals";

describe("metas: macros em g, g/kg e %", () => {
  it("editar a proteína em % põe a gordura em 20% e o resto no carboidrato", () => {
    const { macros, limited } = editMacro(EMPTY_MACROS, 2000, "proteinG", 25, "pct");
    expect(limited).toBe(false);
    expect(macros).toEqual({ proteinG: { g: 125, pct: 25 }, carbsG: { g: 275, pct: 55 }, fatG: { g: 44, pct: 20 } });
    expect(macroPctSum(macros)).toBe(100);
  });

  it("editar a proteína em gramas mantém os gramas digitados", () => {
    const { macros } = editMacro(EMPTY_MACROS, 2000, "proteinG", 150, "g");
    expect(macros.proteinG).toEqual({ g: 150, pct: 30 });
    expect(macros.carbsG).toEqual({ g: 250, pct: 50 });
  });

  it("editar a gordura divide o restante entre proteína e carboidrato", () => {
    const { macros } = editMacro(EMPTY_MACROS, 2000, "fatG", 30, "pct");
    expect(macros).toEqual({ proteinG: { g: 175, pct: 35 }, carbsG: { g: 175, pct: 35 }, fatG: { g: 67, pct: 30 } });
  });

  it("limita ao disponível", () => {
    const { macros, limited } = editMacro(EMPTY_MACROS, 2000, "proteinG", 90, "pct");
    expect(limited).toBe(true);
    expect(macros.proteinG?.pct).toBe(80);
    expect(macros.carbsG?.pct).toBe(0);
  });

  it("muda as kcal mantendo as %", () => {
    const draft = macrosFromGoal({ kcal: 2000, proteinG: 125, carbsG: 275, fatG: 44, macroPct: { proteinG: 25, carbsG: 55, fatG: 20 } });
    const m = macrosForKcal(draft, 1600);
    expect(m.proteinG).toEqual({ g: 100, pct: 25 });
    expect(m.fatG).toEqual({ g: 36, pct: 20 });
    expect(macrosForKcal(draft, 2000)).toBe(draft.macros);
  });

  it("converte gramas para g/kg e %", () => {
    expect(fromGrams(140, "gkg", "proteinG", 2000, 70)).toBe(2);
    expect(fromGrams(140, "pct", "proteinG", 2000, null)).toBeCloseTo(28);
    expect(fromGrams(140, "gkg", "proteinG", 2000, null)).toBeNull();
  });

  it("sugestão de meta nova: proteína 1,6 g/kg, gordura 30% e o carboidrato completando", () => {
    const m = suggestedMacros(2000, 70);
    expect(m).toEqual({ proteinG: { g: 112, pct: 22.4 }, carbsG: { g: 238, pct: 47.6 }, fatG: { g: 67, pct: 30 } });
    expect(macroPctSum(m)).toBe(100);
  });

  it("sugestão sem peso: proteína 20%", () => {
    expect(suggestedMacros(2000, null)).toEqual({ proteinG: { g: 100, pct: 20 }, carbsG: { g: 250, pct: 50 }, fatG: { g: 67, pct: 30 } });
  });

  it("sugestão com pouca energia: a proteína para no que sobra da gordura", () => {
    const m = suggestedMacros(1200, 150);
    expect(m.proteinG).toEqual({ g: 210, pct: 70 });
    expect(m.carbsG).toEqual({ g: 0, pct: 0 });
    expect(macroPctSum(m)).toBe(100);
  });

  it("sugestão sem kcal: só porcentagens, sem dividir por zero", () => {
    const m = suggestedMacros(0, 70);
    expect(m).toEqual({ proteinG: { g: 0, pct: 20 }, carbsG: { g: 0, pct: 50 }, fatG: { g: 0, pct: 30 } });
    expect(macroPctSum(m)).toBe(100);
  });

  it("peso de referência da meta: digitado, da fórmula ou o mais recente", () => {
    const base = { kcal: 2000, proteinG: 140, carbsG: null, fatG: null, fiberG: null, macroInputMode: "gkg" as const, source: "manual" as const };
    expect(goalWeight({ ...base, referenceWeightKg: 68 }, 72)).toBe(68);
    expect(goalWeight({ ...base, referenceWeightKg: null }, 72)).toBe(72);
  });
});

describe("dados da fórmula", () => {
  // 01/12, 23:30 em São Paulo.
  const now = new Date("2026-12-02T02:30:00Z");

  it("lista o que falta", () => {
    const r = formulaInputs({ assessment: null, sex: null, birthDate: null, now });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.missing).toHaveLength(3);
  });

  it("idade e dias desde a avaliação no dia de São Paulo", () => {
    const assessment = { id: "av-1", date: "2026-11-01", weightKg: 70, heightM: 1.65 };
    const r = formulaInputs({ assessment, sex: "F", birthDate: "1990-12-02", now });
    expect(r).toMatchObject({ ok: true, ageYears: 35, daysOld: 30, weightKg: 70 });
  });
});
