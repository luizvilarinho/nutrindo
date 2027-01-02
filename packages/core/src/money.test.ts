import { describe, expect, it } from "vitest";
import { centsInput, fmtCents, parseCents } from "./money";

describe("parseCents", () => {
  it("lê os formatos aceitos", () => {
    const cases: [string, number | null][] = [
      ["300", 30000],
      ["300,00", 30000],
      ["1.500", 150000],
      ["1.500,50", 150050],
      ["R$ 19,99", 1999],
      ["r$0,29", 29],
      ["1.234,56", 123456],
      ["1,5", 150],
      ["1,50", 150],
      ["1.50", 150],
      ["300,", 30000],
      ["0", 0],
      ["", null],
      ["  ", null],
    ];
    for (const [text, cents] of cases) expect(parseCents(text), text).toBe(cents);
  });

  it("todo valor de 2 casas volta igual", () => {
    for (let cents = 0; cents <= 10_000_000; cents += 9973) expect(parseCents(centsInput(cents))).toBe(cents);
  });

  it("recusa vírgula que pode ser de milhar, em vez de virar R$ 1,50", () => {
    for (const text of ["1,500", "R$ 1,500", "1, 500", "1,500.00", "1,500,00", "10,000", "300,000", "1.500,500"]) expect(parseCents(text), text).toBeNaN();
  });

  it("recusa negativo, texto e mais de 2 casas", () => {
    for (const text of ["-5", "10,999", "abc", "0,001", "R$"]) expect(parseCents(text) ?? "vazio", text).toBe(text === "R$" ? "vazio" : Number.NaN);
  });
});

it("formata com 2 casas e milhar", () => {
  expect(fmtCents(150050)).toBe("R$ 1.500,50");
  expect(fmtCents(30000)).toBe("R$ 300,00");
  expect(fmtCents(5)).toBe("R$ 0,05");
  expect(fmtCents(10_000_000)).toBe("R$ 100.000,00");
  expect(centsInput(30000)).toBe("300,00");
  expect(fmtCents(0)).toBe("R$ 0,00");
});

it("formata valor negativo com o sinal antes do R$", () => {
  expect(fmtCents(-5050)).toBe("− R$ 50,50");
  expect(fmtCents(-5)).toBe("− R$ 0,05");
  expect(fmtCents(-150050)).toBe("− R$ 1.500,50");
});
