import { describe, expect, it } from "vitest";
import { monthSummary } from "./month";

type Rows = Parameters<typeof monthSummary>[1];
const summary = (rows: Partial<Rows>) => monthSummary("2026-03", { payments: [], sessions: [], plans: [], patients: [], ...rows });
const paid = (date: string, amountCents: number) => ({ date, kind: "pagamento" as const, amountCents });
const refund = (date: string, amountCents: number) => ({ date, kind: "devolucao" as const, amountCents });
const session = (date: string, patientId: string, result: "realizada" | "falta" = "realizada") => ({ date, patientId, result });

/** 23h30 do último dia de março em São Paulo e 0h do dia 1º de abril. */
const LAST_NIGHT = new Date("2026-04-01T02:30:00Z");
const NEXT_MONTH = new Date("2026-04-01T03:00:00Z");

describe("monthSummary", () => {
  it("mês vazio dá tudo zero", () => {
    expect(summary({})).toEqual({
      receivedCents: 0,
      paidCents: 0,
      refundedCents: 0,
      sessionsDone: 0,
      sessionsMissed: 0,
      patientsSeen: 0,
      plansPublished: 0,
      newPatients: 0,
    });
  });

  it("recebido é pagamento menos devolução e pode ser negativo", () => {
    expect(summary({ payments: [paid("2026-03-01", 30000), paid("2026-03-31", 5000), refund("2026-03-10", 10000)] })).toMatchObject({
      paidCents: 35000,
      refundedCents: 10000,
      receivedCents: 25000,
    });
    expect(summary({ payments: [paid("2026-03-01", 5000), refund("2026-03-10", 10000)] }).receivedCents).toBe(-5000);
  });

  it("dias dos meses vizinhos não contam", () => {
    const result = summary({
      payments: [paid("2026-02-28", 100), paid("2026-03-01", 10), paid("2026-03-31", 1), paid("2026-04-01", 1000)],
      sessions: [session("2026-02-28", "a"), session("2026-03-31", "b"), session("2026-04-01", "c", "falta")],
    });
    expect(result).toMatchObject({ paidCents: 11, sessionsDone: 1, sessionsMissed: 0, patientsSeen: 1 });
  });

  it("pacientes atendidos são distintos; falta fica à parte", () => {
    const sessions = [session("2026-03-02", "a"), session("2026-03-09", "a"), session("2026-03-09", "b", "falta")];
    expect(summary({ sessions })).toMatchObject({ sessionsDone: 2, sessionsMissed: 1, patientsSeen: 1 });
  });

  it("planos: um por paciente, no fuso de São Paulo", () => {
    const plans = [
      { patientId: "a", publishedAt: new Date("2026-03-05T12:00:00Z") },
      { patientId: "a", publishedAt: new Date("2026-03-06T12:00:00Z") },
      { patientId: "b", publishedAt: LAST_NIGHT },
      { patientId: "c", publishedAt: NEXT_MONTH },
      { patientId: "d", publishedAt: null },
    ];
    expect(summary({ plans }).plansPublished).toBe(2);
  });

  it("pacientes novos, no fuso de São Paulo", () => {
    expect(summary({ patients: [{ createdAt: LAST_NIGHT }, { createdAt: NEXT_MONTH }] }).newPatients).toBe(1);
  });
});
