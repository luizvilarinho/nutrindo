import { randomUUID } from "node:crypto";
import { buildCarePackage, careSummary, draftContentSchema, mealsForDate, planContentSchema, planDays, planGoalSchema, templateContentSchema, type Food, type PlanItem } from "@nutrindo/core";
import { describe, expect, it } from "vitest";
import { REFERENCE_FOODS, REFERENCE_TACO_CODES, referenceMeasureId } from "../reference-measures";
import { CHECKIN_DAYS } from "./checkins";
import { zonedInstant } from "./random";
import { generateDevScenario } from "./scenario";
import { DEMO_INVITE, DEV_USERS } from "./users";

// Alimentos da TACO de mentira (sem banco), com as medidas de referência.
const tacoFoods = new Map<number, Food>(
  REFERENCE_TACO_CODES.map((code) => {
    const ref = REFERENCE_FOODS[code]!;
    return [
      code,
      {
        id: randomUUID(),
        name: `Alimento TACO ${code}`,
        friendlyName: ref.friendly,
        friendlyPlural: ref.friendlyPlural,
        source: "taco",
        tacoCode: code,
        group: null,
        per100g: { kcal: 100 + code, proteinG: 5, carbsG: 15, fatG: 3, fiberG: 1 },
        measures: ref.measures.map(([label, plural, grams, reviewed = true], i) => ({
          id: referenceMeasureId(code, i),
          label,
          plural,
          grams,
          source: "pof" as const,
          reviewed,
        })),
        status: "ativo",
      },
    ];
  }),
);

// 01/12, 15:00 em São Paulo.
const now = new Date("2026-12-01T18:00:00Z");
let tokens = 0;
const scenario = generateDevScenario({ now, tacoFoods, uuid: randomUUID, token: () => `token-${++tokens}` });
const plansById = new Map(scenario.plans.map((p) => [p.id, p]));

function allRows(items: PlanItem[]) {
  return items.flatMap((i) => [i, ...i.substitutions]);
}

describe("seed de desenvolvimento: planos", () => {
  it("publicados e arquivados têm snapshot em todos os itens e passam no schema do documento", () => {
    const frozen = scenario.plans.filter((p) => p.status !== "rascunho");
    expect(frozen.length).toBeGreaterThan(0);
    for (const p of frozen) {
      const rows = p.meals.flatMap((m) => [...allRows(m.items), ...m.options.flatMap((o) => allRows(o.items))]);
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) expect(r.snapshot, `${p.title}: ${r.foodId}`).toBeDefined();
      expect(planContentSchema.safeParse(p).success).toBe(true);
    }
  });

  it("rascunhos e modelos passam no schema; metas copiadas passam no schema da meta", () => {
    for (const p of scenario.plans.filter((x) => x.status === "rascunho"))
      expect(draftContentSchema.safeParse(p).success).toBe(true);
    for (const t of scenario.templates) expect(templateContentSchema.safeParse(t).success).toBe(true);
    for (const p of scenario.plans) if (p.goal) expect(planGoalSchema.safeParse(p.goal).success, p.title).toBe(true);
  });

  it("Marina: ciclo de carboidratos com duas dietas, domingo livre e fim em 5 dias", () => {
    const marina = scenario.patients.find((p) => p.accountKey === "marina")!;
    const plan = scenario.plans.find((p) => p.patientId === marina.id && p.status === "publicado")!;
    expect(planDays(plan).map((d) => [d.name, d.weekdays])).toEqual([["Proteica", [0, 1, 3, 4]], ["Carboidrato", [2, 5]]]);
    expect(plan.endsOn).toBe("2026-12-06");
    expect(scenario.plans.filter((p) => p.id !== plan.id).every((p) => !p.days && p.endsOn === null)).toBe(true);
  });

  it("nenhum paciente com dois planos vigentes", () => {
    const published = scenario.plans.filter((p) => p.status === "publicado").map((p) => p.patientId);
    expect(new Set(published).size).toBe(published.length);
  });
});

describe("seed de desenvolvimento: check-ins", () => {
  it("só depois da publicação, em refeição do plano e na janela de 30 dias", () => {
    expect(scenario.checkIns.length).toBeGreaterThan(0);
    const oldest = zonedInstant("2026-10-31", "00:00", "America/Sao_Paulo");
    for (const c of scenario.checkIns) {
      const plan = plansById.get(c.planId);
      expect(plan?.publishedAt).toBeTruthy();
      expect(c.at >= plan!.publishedAt!).toBe(true);
      expect(c.at <= now.toISOString()).toBe(true);
      expect(c.at >= oldest).toBe(true);
      expect(mealsForDate(plan!, c.date).some((m) => m.id === c.mealId)).toBe(true);
    }
    expect(CHECKIN_DAYS).toBe(30);
  });

  it("um check-in por paciente, dia e refeição", () => {
    const keys = scenario.checkIns.map((c) => `${c.patientId}|${c.date}|${c.mealId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("seed de desenvolvimento: pacientes e contas", () => {
  it("e-mails únicos por nutricionista e contas com o e-mail do cadastro", () => {
    for (const key of ["nutri", "nutri2"] as const) {
      const emails = scenario.patients.filter((p) => p.nutritionistKey === key && p.email).map((p) => p.email);
      expect(new Set(emails).size).toBe(emails.length);
    }
    for (const p of scenario.patients.filter((x) => x.accountKey)) {
      expect(p.email).toBe(DEV_USERS[p.accountKey!].email);
      expect(p.invite?.status).toBe("accepted");
    }
    expect(scenario.patients.filter((p) => p.accountKey).map((p) => p.accountKey).sort()).toEqual(["marina", "rafael", "tiago"]);
  });

  it("convite de demonstração pendente, dentro da validade e com atendimento remoto", () => {
    const beatriz = scenario.patients.find((p) => p.invite?.token === DEMO_INVITE.token);
    expect(beatriz).toMatchObject({ email: DEMO_INVITE.email, remoteCare: true, accountKey: null });
    expect(beatriz?.invite?.status).toBe("pending");
    expect(beatriz!.invite!.expiresAt > now.toISOString()).toBe(true);
  });

  it("segunda nutricionista com 2 pacientes", () => {
    expect(scenario.patients.filter((p) => p.nutritionistKey === "nutri2")).toHaveLength(2);
    expect(scenario.patients.filter((p) => p.nutritionistKey === "nutri")).toHaveLength(48);
  });

  it("mesma entrada, mesmo cenário (fora ids e tokens)", () => {
    const again = generateDevScenario({ now, tacoFoods, uuid: randomUUID, token: () => "t" });
    expect(again.patients.map((p) => p.name)).toEqual(scenario.patients.map((p) => p.name));
    expect(again.checkIns.length).toBe(scenario.checkIns.length);
    expect(again.plans.length).toBe(scenario.plans.length);
  });
});

describe("seed de desenvolvimento: contratações", () => {
  const { packages, payments, sessions } = scenario.care;
  const of = (name: string) => {
    const patient = scenario.patients.find((p) => p.nutritionistKey === "nutri" && p.name === name)!;
    return packages
      .filter((p) => p.patientId === patient.id)
      .map((p) => {
        const paid = payments.filter((e) => e.packageId === p.id && !e.voidedAt);
        const sum = (kind: string) => paid.filter((e) => e.kind === kind).reduce((total, e) => total + e.amountCents, 0);
        return buildCarePackage(p, {
          paidCents: sum("pagamento"),
          refundedCents: sum("devolucao"),
          usedSessions: sessions.filter((s) => s.packageId === p.id && !s.voidedAt).length,
        });
      });
  };

  it("cada caso com o saldo esperado", () => {
    expect(careSummary(of("Marina Costa"))).toEqual({ remaining: 2, total: 4, dueCents: 0 });
    expect(careSummary(of("Lucas Ferreira"))).toEqual({ remaining: 3, total: 4, dueCents: 30000 });
    expect(of("Lucas Ferreira")[0]!.paymentDueOn).toBe("2026-12-08");
    expect(careSummary(of("Carla Lima"))).toEqual({ remaining: 0, total: null, dueCents: 20000 });
    expect(of("João Souza")).toMatchObject([{ remaining: 0, dueCents: 0, state: "concluida" }]);
    expect(of("Paulo Azevedo")).toMatchObject([{ remaining: 2, dueCents: 0, validUntil: "2026-11-21" }]);
    expect(of("Helena Prado")).toMatchObject([
      { state: "encerrada", paidCents: 60000, refundedCents: 30000, unreceivedCents: 0 },
      { state: "andamento", remaining: 3, dueCents: 0 },
    ]);
    expect(careSummary(of("Gustavo Ramos"))).toEqual({ remaining: 0, total: null, dueCents: 18000 });
    expect(scenario.patients.find((p) => p.name === "Gustavo Ramos")!.active).toBe(false);
    expect(payments.filter((p) => p.voidedAt)).toHaveLength(1);
  });

  it("não muda os check-ins sorteados", () => {
    expect(scenario.checkIns).toHaveLength(1756);
  });
});
