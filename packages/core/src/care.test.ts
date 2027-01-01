import { describe, expect, it } from "vitest";
import { buildCarePackage, careSummary, defaultDescription, nextPackage, packageEditErrors, sortCareHistory, type CareEntry, type CareTotals } from "./care";

type Fields = Parameters<typeof buildCarePackage>[0];

function pkg(fields: Partial<Fields> = {}, totals: Partial<CareTotals> = {}) {
  return buildCarePackage(
    {
      id: "p1",
      patientId: "pac",
      kind: "pacote",
      description: "Pacote de 4 consultas",
      sessionCount: 4,
      usedBefore: 0,
      priceCents: 60000,
      contractedOn: "2026-12-01",
      paymentDueOn: null,
      validUntil: null,
      createdAt: "2026-12-01T12:00:00.000Z",
      updatedAt: "2026-12-01T12:00:00.000Z",
      closedAt: null,
      voidedAt: null,
      ...fields,
    },
    { paidCents: 0, refundedCents: 0, usedSessions: 0, ...totals },
  );
}
const CLOSED = "2026-12-20T12:00:00.000Z";

describe("saldo da contratação", () => {
  it("E1: pacote de 4, metade paga e 2 consultas", () => {
    expect(pkg({}, { paidCents: 30000, usedSessions: 2 })).toMatchObject({ remaining: 2, dueCents: 30000, state: "andamento" });
  });
  it("E2: com 1 consulta já usada antes", () => {
    expect(pkg({ usedBefore: 1 }, { paidCents: 60000, usedSessions: 1 })).toMatchObject({ remaining: 2, dueCents: 0, state: "andamento" });
  });
  it("E3: avulsa feita e não paga", () => {
    expect(pkg({ kind: "avulsa", sessionCount: 1, priceCents: 20000 }, { usedSessions: 1 })).toMatchObject({ remaining: 0, dueCents: 20000, state: "andamento" });
  });
  it("E4: tudo pago e usado", () => {
    expect(pkg({ sessionCount: 3, priceCents: 45000 }, { paidCents: 45000, usedSessions: 3 })).toMatchObject({ remaining: 0, dueCents: 0, state: "concluida" });
  });
  it("E5: devolução volta para o que falta receber", () => {
    expect(pkg({}, { paidCents: 60000, refundedCents: 15000 })).toMatchObject({ dueCents: 15000, state: "andamento" });
  });
  it("E6 e E7: encerrada sai do resumo e guarda o que ficou sem receber", () => {
    const refunded = pkg({ closedAt: CLOSED }, { paidCents: 60000, refundedCents: 15000 });
    const unpaid = pkg({ closedAt: CLOSED }, { paidCents: 30000 });
    expect(refunded).toMatchObject({ state: "encerrada", unreceivedCents: 0 });
    expect(unpaid).toMatchObject({ state: "encerrada", unreceivedCents: 30000 });
    expect(careSummary([refunded, unpaid])).toEqual({ remaining: 0, total: null, dueCents: 0 });
  });
  it("E8: cortesia de pacote com valor zero", () => {
    expect(pkg({ sessionCount: 2, priceCents: 0 })).toMatchObject({ remaining: 2, dueCents: 0, state: "andamento" });
  });
  it("anulada vence as outras situações", () => {
    expect(pkg({ closedAt: CLOSED, voidedAt: CLOSED })).toMatchObject({ state: "anulada", unreceivedCents: 0 });
  });
});

describe("edição da contratação", () => {
  const totals = { paidCents: 30000, refundedCents: 10000, usedSessions: 2 };
  const data = { priceCents: 20000, sessionCount: 2, usedBefore: 0 };

  it("aceita exatamente o recebido e as consultas usadas", () => {
    expect(packageEditErrors(totals, data)).toEqual({});
  });
  it("recusa valor abaixo do recebido, já sem o devolvido", () => {
    expect(packageEditErrors(totals, { ...data, priceCents: 19999 })).toEqual({ priceCents: expect.stringContaining("já recebido: R$") });
  });
  it("separa as consultas registradas das de antes do cadastro", () => {
    const message = (usedSessions: number, usedBefore: number) => packageEditErrors({ ...totals, usedSessions }, { ...data, sessionCount: 1, usedBefore }).sessionCount;
    expect(message(2, 0)).toContain("menor que 2: 2 consultas registradas aqui. Se");
    expect(message(1, 3)).toContain("menor que 4: 1 consulta registrada aqui e 3 de antes do Nutrindo. Se");
  });
});

describe("próxima contratação", () => {
  const old = pkg({ id: "antiga", contractedOn: "2026-10-01", validUntil: "2026-11-01" });
  const recent = pkg({ id: "nova", contractedOn: "2026-12-01" });

  it("a mais antiga com saldo, mesmo vencida", () => {
    expect(nextPackage([recent, old])?.id).toBe("antiga");
  });
  it("pula a sem saldo, a encerrada e a anulada", () => {
    const used = pkg({ id: "usada", contractedOn: "2026-01-01" }, { usedSessions: 4 });
    const closed = pkg({ id: "encerrada", contractedOn: "2026-01-01", closedAt: CLOSED });
    const voided = pkg({ id: "anulada", contractedOn: "2026-01-01", voidedAt: CLOSED });
    expect(nextPackage([used, closed, voided, recent])?.id).toBe("nova");
    expect(nextPackage([used, closed, voided])).toBeNull();
  });
  it("no empate, a cadastrada antes", () => {
    const first = pkg({ id: "primeira", createdAt: "2026-12-01T10:00:00.000Z" });
    const second = pkg({ id: "segunda", createdAt: "2026-12-01T11:00:00.000Z" });
    expect(nextPackage([second, first])?.id).toBe("primeira");
  });
});

describe("resumo do paciente", () => {
  it("sem contratação", () => {
    expect(careSummary([])).toEqual({ remaining: 0, total: null, dueCents: 0 });
  });
  it("uma com saldo mostra o total; avulsa não", () => {
    expect(careSummary([pkg({}, { paidCents: 30000, usedSessions: 1 })])).toEqual({ remaining: 3, total: 4, dueCents: 30000 });
    expect(careSummary([pkg({ kind: "avulsa", sessionCount: 1 })])).toMatchObject({ remaining: 1, total: null });
  });
  it("a esgotada soma no valor, mas não tira o total da outra", () => {
    const usedUp = pkg({ id: "x" }, { usedSessions: 4 });
    expect(careSummary([usedUp, pkg({}, { paidCents: 60000 })])).toEqual({ remaining: 4, total: 4, dueCents: 60000 });
  });
  it("duas com saldo somam e ficam sem total", () => {
    expect(careSummary([pkg(), pkg({ id: "p2", sessionCount: 2, priceCents: 10000 })])).toEqual({ remaining: 6, total: null, dueCents: 70000 });
  });
});

it("histórico: dia mais recente primeiro e, no mesmo dia, o lançado por último", () => {
  const entry = (id: string, date: string, createdAt: string): CareEntry => ({ type: "consulta", id, date, createdAt, voidedAt: null, packageId: null, result: "realizada" });
  const list = [entry("a", "2026-12-01", "2026-12-05T10:00:00.000Z"), entry("b", "2026-12-03", "2026-12-03T10:00:00.000Z"), entry("c", "2026-12-03", "2026-12-04T10:00:00.000Z")];
  expect(sortCareHistory(list).map((e) => e.id)).toEqual(["c", "b", "a"]);
});

it("texto padrão da descrição", () => {
  expect(defaultDescription("avulsa", 1)).toBe("Consulta avulsa");
  expect(defaultDescription("pacote", 4)).toBe("Pacote de 4 consultas");
});
