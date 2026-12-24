import { describe, expect, it } from "vitest";
import {
  comparePlans,
  effectivePlanId,
  findPlan,
  getPlan,
  isOfferedPlan,
  overdueExpired,
  PLANS,
  prorateUpgrade,
  type SubscriptionSnapshot,
} from "./billing";

const NOW = new Date("2026-12-11T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (n: number) => new Date(NOW.getTime() + n * DAY);

function sub(patch: Partial<SubscriptionSnapshot> = {}): SubscriptionSnapshot {
  return { planId: "essencial", scheduledPlanId: null, scheduledFrom: null, status: "active", overdueSince: null, paidUntil: null, ...patch };
}

describe("faixas à venda", () => {
  it("são a gratuita até 10 pacientes e a Essencial sem limite", () => {
    expect(PLANS.map(({ id, monthlyPrice, maxPatients }) => ({ id, monthlyPrice, maxPatients }))).toEqual([
      { id: "inicial", monthlyPrice: 0, maxPatients: 10 },
      { id: "essencial", monthlyPrice: 65, maxPatients: Infinity },
    ]);
  });

  it("a Profissional segue conhecida, mas fora de oferta", () => {
    expect(findPlan("profissional")?.name).toBe("Profissional");
    expect(isOfferedPlan("profissional")).toBe(false);
    expect(isOfferedPlan("essencial")).toBe(true);
    expect(isOfferedPlan("outra")).toBe(false);
  });

  it("a ordem não depende do limite (duas faixas podem ser ilimitadas)", () => {
    expect(getPlan("profissional").maxPatients).toBe(getPlan("essencial").maxPatients);
    expect(comparePlans("profissional", "essencial")).toBeGreaterThan(0);
    expect(comparePlans("inicial", "essencial")).toBeLessThan(0);
    expect(comparePlans("essencial", "essencial")).toBe(0);
  });
});

describe("faixa efetiva", () => {
  it("sem assinatura é a gratuita", () => {
    expect(effectivePlanId([], NOW)).toBe("inicial");
  });

  it("contratação pendente não dá faixa", () => {
    expect(effectivePlanId([sub({ status: "pending", planId: "profissional" })], NOW)).toBe("inicial");
  });

  it("assinatura ativa vale a faixa dela", () => {
    expect(effectivePlanId([sub({ planId: "profissional" })], NOW)).toBe("profissional");
  });

  it("descida agendada só vale a partir da data", () => {
    const before = sub({ planId: "profissional", scheduledPlanId: "essencial", scheduledFrom: daysFromNow(3) });
    expect(effectivePlanId([before], NOW)).toBe("profissional");
    const after = sub({ planId: "profissional", scheduledPlanId: "essencial", scheduledFrom: daysFromNow(-1) });
    expect(effectivePlanId([after], NOW)).toBe("essencial");
  });

  it("atraso mantém a faixa até o 15º dia", () => {
    const day14 = sub({ overdueSince: daysFromNow(-14) });
    expect(overdueExpired(day14, NOW)).toBe(false);
    expect(effectivePlanId([day14], NOW)).toBe("essencial");
    const day15 = sub({ overdueSince: daysFromNow(-15) });
    expect(overdueExpired(day15, NOW)).toBe(true);
    expect(effectivePlanId([day15], NOW)).toBe("inicial");
  });

  it("cancelada vale até o fim do período pago", () => {
    expect(effectivePlanId([sub({ status: "canceled", paidUntil: daysFromNow(5) })], NOW)).toBe("essencial");
    expect(effectivePlanId([sub({ status: "canceled", paidUntil: daysFromNow(-1) })], NOW)).toBe("inicial");
  });

  it("entre canceladas ainda pagas, vale a maior", () => {
    const paidUntil = daysFromNow(5);
    const subs = [sub({ status: "canceled", paidUntil }), sub({ status: "canceled", planId: "profissional", paidUntil })];
    expect(effectivePlanId(subs, NOW)).toBe("profissional");
    expect(effectivePlanId([...subs].reverse(), NOW)).toBe("profissional");
  });

  it("ativa com atraso vencido cai na cancelada ainda paga", () => {
    const subs = [
      sub({ planId: "profissional", overdueSince: daysFromNow(-20) }),
      sub({ status: "canceled", planId: "essencial", paidUntil: daysFromNow(5) }),
    ];
    expect(effectivePlanId(subs, NOW)).toBe("essencial");
  });
});

describe("diferença proporcional da subida", () => {
  const base = { fromPrice: 65, toPrice: 150 };

  it("no primeiro dia do ciclo cobra a diferença inteira", () => {
    expect(prorateUpgrade({ ...base, today: "2026-11-15", nextCharge: "2026-12-15" })).toEqual({ amount: 85, remainingDays: 30, cycleDays: 30 });
  });

  it("no último dia antes da cobrança cobra um dia; no dia da cobrança, nada", () => {
    expect(prorateUpgrade({ ...base, today: "2026-12-14", nextCharge: "2026-12-15" })).toEqual({ amount: 2.83, remainingDays: 1, cycleDays: 30 });
    expect(prorateUpgrade({ ...base, today: "2026-12-15", nextCharge: "2026-12-15" })).toMatchObject({ amount: 0, remainingDays: 0 });
  });

  it("o ciclo tem de 28 a 31 dias, conforme o mês anterior à cobrança", () => {
    expect(prorateUpgrade({ ...base, today: "2027-03-01", nextCharge: "2027-03-15" }).cycleDays).toBe(28);
    expect(prorateUpgrade({ ...base, today: "2028-03-01", nextCharge: "2028-03-15" }).cycleDays).toBe(29);
    expect(prorateUpgrade({ ...base, today: "2026-12-01", nextCharge: "2026-12-15" }).cycleDays).toBe(30);
    expect(prorateUpgrade({ ...base, today: "2027-01-01", nextCharge: "2027-01-15" }).cycleDays).toBe(31);
    // 31/03: o ciclo começa no último dia de fevereiro.
    expect(prorateUpgrade({ ...base, today: "2027-03-30", nextCharge: "2027-03-31" })).toMatchObject({ cycleDays: 31, remainingDays: 1 });
  });

  it("arredonda para centavos (meio centavo para cima)", () => {
    // 8500 × 10 ÷ 31 = 2741,94 centavos
    expect(prorateUpgrade({ ...base, today: "2027-01-05", nextCharge: "2027-01-15" }).amount).toBe(27.42);
    // 1 centavo × 15 ÷ 30 = 0,5 centavo
    expect(prorateUpgrade({ fromPrice: 65, toPrice: 65.01, today: "2026-11-30", nextCharge: "2026-12-15" }).amount).toBe(0.01);
  });

  it("data de hoje fora do ciclo fica limitada; descida não gera cobrança", () => {
    expect(prorateUpgrade({ ...base, today: "2026-10-01", nextCharge: "2026-12-15" })).toMatchObject({ amount: 85, remainingDays: 30 });
    expect(prorateUpgrade({ ...base, today: "2026-12-20", nextCharge: "2026-12-15" })).toMatchObject({ amount: 0, remainingDays: 0 });
    expect(prorateUpgrade({ fromPrice: 150, toPrice: 65, today: "2026-12-01", nextCharge: "2026-12-15" }).amount).toBe(0);
  });
});
