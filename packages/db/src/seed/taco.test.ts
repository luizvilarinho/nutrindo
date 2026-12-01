import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tacoFoodToRow, tacoValueToNumber, type TacoFile, type TacoFood } from "./taco";

const taco = JSON.parse(
  readFileSync(new URL("../../data/taco-4a-edicao.json", import.meta.url), "utf8"),
) as TacoFile;
const byCode = (code: number) => taco.foods.find((f) => f.code === code) as TacoFood;

describe("tacoValueToNumber", () => {
  it("mantém números e converte marcadores", () => {
    expect(tacoValueToNumber(12.5)).toBe(12.5);
    expect(tacoValueToNumber("Tr")).toBe(0);
    expect(tacoValueToNumber("NA")).toBe(0);
    expect(tacoValueToNumber("*")).toBeNull();
    expect(tacoValueToNumber(null)).toBeNull();
    expect(tacoValueToNumber(undefined)).toBeNull();
  });
});

describe("tacoFoodToRow", () => {
  it("converte arroz tipo 1 cozido", () => {
    expect(tacoFoodToRow(byCode(3))).toMatchObject({
      name: "Arroz, tipo 1, cozido",
      category: "Cereais e derivados",
      source: "taco",
      status: "approved",
      tacoCode: "3",
      energyKcal: 128.26,
      proteinG: 2.52,
      carbsG: 28.06,
      fatG: 0.23,
      fiberG: 1.56,
    });
  });

  it("óleo: proteína e carboidrato NA contam como 0", () => {
    expect(tacoFoodToRow(byCode(272))).toMatchObject({
      name: "Óleo, de soja",
      proteinG: 0,
      carbsG: 0,
      fatG: 100,
    });
  });

  it("leite integral em reavaliação fica pendente e sem macros", () => {
    const leite = tacoFoodToRow(byCode(458));
    expect(leite).toMatchObject({ status: "pending", energyKcal: null, proteinG: null });
    expect(leite.nutrients?.calciumMg).toBeCloseTo(122.58);
  });

  it("não inclui no jsonb nutriente sem dado", () => {
    expect(tacoFoodToRow(byCode(1)).nutrients).not.toHaveProperty("vitaminCMg");
  });
});

describe("arquivo da TACO", () => {
  const rows = taco.foods.map(tacoFoodToRow);

  it("tem os 597 alimentos em 15 grupos, sem códigos repetidos", () => {
    expect(rows).toHaveLength(597);
    expect(taco.groups).toHaveLength(15);
    expect(new Set(rows.map((r) => r.tacoCode)).size).toBe(597);
  });

  it("só os 4 alimentos em reavaliação ficam pendentes", () => {
    expect(rows.filter((r) => r.status === "pending").map((r) => r.tacoCode)).toEqual([
      "450",
      "457",
      "458",
      "591",
    ]);
  });

  it("aplica as correções de nome da planilha", () => {
    expect(byCode(540).name).toBe("Feijoada");
    expect(byCode(472).name).toBe("Cana, aguardente");
    expect(byCode(474).name).toBe("Cerveja, pilsen");
  });

  it("nomes sem espaços sobrando", () => {
    for (const r of rows) expect(r.name).toBe(r.name.trim().replace(/\s+/g, " "));
  });
});
