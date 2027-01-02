import { describe, expect, it } from "vitest";
import { carePackageSchema, carePaymentSchema, careSessionSchema, pastMonthSchema } from "./care-schemas";
import { addDays, addMonths, APP_TIME_ZONE, todayIn } from "./dates";
import { fieldErrors } from "./schemas";

const today = todayIn(APP_TIME_ZONE, new Date());
const tomorrow = addDays(today, 1);
const PACKAGE = { kind: "pacote", description: "", sessionCount: 4, usedBefore: 0, priceCents: 60000, contractedOn: today, paymentDueOn: null, validUntil: null };
const PAYMENT = { kind: "pagamento", amountCents: 30000, paidOn: today, method: "pix", note: "" };

const errorsOf = (schema: { safeParse: typeof carePackageSchema.safeParse }, value: unknown) => {
  const r = schema.safeParse(value);
  return r.success ? {} : fieldErrors(r.error);
};
const pkgErrors = (values: object) => errorsOf(carePackageSchema, { ...PACKAGE, ...values });
const payErrors = (values: object) => errorsOf(carePaymentSchema as never, { ...PAYMENT, ...values });

describe("contratação", () => {
  it("aceita pacote, avulsa, cortesia e datas futuras de vencimento e validade", () => {
    expect(pkgErrors({ paymentDueOn: tomorrow, validUntil: tomorrow, usedBefore: 4 })).toEqual({});
    expect(pkgErrors({ kind: "avulsa", sessionCount: 1, priceCents: 0 })).toEqual({});
  });
  it("quantidade conforme o tipo", () => {
    expect(pkgErrors({ kind: "avulsa", sessionCount: 2 })).toHaveProperty("sessionCount");
    expect(pkgErrors({ kind: "avulsa", sessionCount: 1, usedBefore: 1 })).toHaveProperty("usedBefore");
    for (const sessionCount of [1, 0, 101, 2.5, Number.NaN, null]) expect(pkgErrors({ sessionCount })).toEqual({ sessionCount: "Informe de 2 a 100 consultas" });
  });
  it("já usadas, validade e datas", () => {
    expect(pkgErrors({ usedBefore: 5 })).toEqual({ usedBefore: "Não pode passar do total de consultas" });
    expect(pkgErrors({ validUntil: addDays(today, -1) })).toEqual({ validUntil: "A validade não pode ser antes da contratação" });
    expect(pkgErrors({ contractedOn: tomorrow })).toEqual({ contractedOn: "A data não pode estar no futuro" });
    expect(pkgErrors({ contractedOn: "" })).toEqual({ contractedOn: "Informe uma data válida" });
    expect(pkgErrors({ contractedOn: "1999-12-31" })).toEqual({ contractedOn: "Informe uma data válida" });
  });
  it("valor e descrição, com todos os erros de uma vez", () => {
    expect(pkgErrors({ priceCents: null, usedBefore: 9 })).toEqual({ priceCents: "Informe o valor, como 300,00", usedBefore: "Não pode passar do total de consultas" });
    expect(pkgErrors({ priceCents: Number.NaN })).toEqual({ priceCents: "Informe o valor, como 300,00" });
    expect(pkgErrors({ priceCents: 10_000_001 })).toEqual({ priceCents: "O valor pode ir até R$ 100.000,00" });
    expect(pkgErrors({ description: "x".repeat(61) })).toEqual({ description: "Use até 60 caracteres" });
  });
});

it("pagamento: valor, dia e observação", () => {
  expect(payErrors({})).toEqual({});
  expect(payErrors({ amountCents: 0 })).toEqual({ amountCents: "Informe o valor, como 300,00" });
  expect(payErrors({ amountCents: null })).toEqual({ amountCents: "Informe o valor, como 300,00" });
  expect(payErrors({ paidOn: tomorrow })).toEqual({ paidOn: "A data não pode estar no futuro" });
  expect(payErrors({ note: "x".repeat(201) })).toEqual({ note: "Use até 200 caracteres" });
});

it("consulta: dia e resultado", () => {
  expect(careSessionSchema.safeParse({ date: today, result: "falta" }).success).toBe(true);
  expect(careSessionSchema.safeParse({ date: tomorrow, result: "falta" }).success).toBe(false);
});

it("mês: de 2000 até o atual", () => {
  const month = today.slice(0, 7);
  for (const ok of [month, "2000-01"]) expect(pastMonthSchema.safeParse(ok).success, ok).toBe(true);
  for (const bad of [addMonths(month, 1), "1999-12", "2026-13", "2026-1", "", null]) expect(pastMonthSchema.safeParse(bad).success, String(bad)).toBe(false);
});
