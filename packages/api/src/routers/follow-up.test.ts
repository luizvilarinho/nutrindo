import { randomUUID } from "node:crypto";
import { APP_TIME_ZONE, addDays, addMonths, todayIn } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  callerFor,
  closeTestDb,
  createCarePackage,
  createNutritionist,
  createPatient,
  createPlan,
  createProfile,
  createUser,
  hasDb,
  linkPatient,
  withRollback,
} from "../test/harness";
import { calendarGrid } from "./follow-up";

/** Plano publicado com duas refeições, há `daysAgo` dias. */
async function publishedPlan(tx: Database, patient: { id: string }, nutritionistId: string, publishedAt: Date) {
  const [plan] = await tx
    .insert(schema.plans)
    .values({
      patientId: patient.id,
      nutritionistId,
      title: "Plano",
      status: "published",
      publishedAt,
      content: {
        generalNotes: "",
        meals: [
          { id: "m1", name: "Café da manhã", time: "00:00", items: [], notes: "", options: [] },
          { id: "m2", name: "Almoço", time: "00:01", items: [], notes: "", options: [] },
        ],
      },
    })
    .returning({ id: schema.plans.id });
  return plan!;
}

type NewPayment = typeof schema.carePayments.$inferInsert;
type NewSession = typeof schema.careSessions.$inferInsert;

const payment = (packageId: string, paidOn: string, amountCents: number, more: Partial<NewPayment> = {}): NewPayment => ({
  id: randomUUID(),
  packageId,
  kind: "payment",
  amountCents,
  paidOn,
  method: "pix",
  ...more,
});
const session = (patientId: string, occurredOn: string, more: Partial<NewSession> = {}): NewSession => ({
  id: randomUUID(),
  patientId,
  occurredOn,
  outcome: "done",
  ...more,
});
const setCreatedAt = (tx: Database, patient: { id: string }, createdAt: Date) =>
  tx.update(schema.patients).set({ createdAt }).where(eq(schema.patients.id, patient.id));

const EMPTY_SUMMARY = {
  receivedCents: 0,
  paidCents: 0,
  refundedCents: 0,
  sessionsDone: 0,
  sessionsMissed: 0,
  patientsSeen: 0,
  plansPublished: 0,
  newPatients: 0,
};

describe.skipIf(!hasDb)("followUp", () => {
  afterAll(closeTestDb);

  it("posse nas três consultas; paciente e anônimo não chamam", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const patient = await createPatient(tx, b.id);
      const caller = callerFor(tx, a);
      await expect(caller.followUp.adherence({ patientId: patient.id, days: 7 })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.followUp.checkIns({ patientId: patient.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.followUp.calendar({ patientId: patient.id, month: "2026-12" })).rejects.toMatchObject({ code: "NOT_FOUND" });

      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      await linkPatient(tx, patient, user);
      await expect(callerFor(tx, user).followUp.checkIns({ patientId: patient.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, null).followUp.checkIns({ patientId: patient.id })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));

  it("grade do calendário cobre semanas de segunda a domingo", () => {
    const grid = calendarGrid("2026-12");
    expect(grid[0]).toBe("2026-11-30");
    expect(grid.at(-1)).toBe("2027-01-03");
    expect(grid).toHaveLength(35);
  });

  it("adesão, check-ins e calendário com as datas de São Paulo", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const patient = await createPatient(tx, nutri.id);
      const now = new Date();
      const today = todayIn(APP_TIME_ZONE, now);
      const yesterday = addDays(today, -1);
      const plan = await publishedPlan(tx, patient, nutri.id, new Date(now.getTime() - 3 * 86_400_000));
      await tx.insert(schema.checkIns).values([
        { patientId: patient.id, planId: plan.id, mealId: "m1", mealName: "Café da manhã", date: yesterday, status: "followed" },
        { patientId: patient.id, planId: plan.id, mealId: "m2", mealName: "Almoço", date: yesterday, status: "missed", note: "Comi fora" },
        { patientId: patient.id, planId: plan.id, mealId: "m1", mealName: "Café da manhã", date: today, status: "followed" },
      ]);
      const caller = callerFor(tx, nutri);

      const a7 = await caller.followUp.adherence({ patientId: patient.id, days: 7 });
      expect(a7).toMatchObject({ checkIns: 3, followed: 2, missed: 1 });
      expect(a7.followedPct).toBeCloseTo((2 / 3) * 100);

      const list = await caller.followUp.checkIns({ patientId: patient.id });
      expect(list).toHaveLength(3);
      expect(list.map((c) => c.status).sort()).toEqual(["nao", "segui", "segui"]);

      const month = await caller.followUp.calendar({ patientId: patient.id, month: today.slice(0, 7) });
      const status = new Map(month.map((d) => [d.date, d.status]));
      expect(status.get(today)).toBe("ok");
      if (yesterday.slice(0, 7) === today.slice(0, 7)) expect(status.get(yesterday)).toBe("part");
      expect(status.get(addDays(today, 1))).toBe(month.some((d) => d.date === addDays(today, 1)) ? "future" : undefined);

      const { overview } = await caller.patients.get({ id: patient.id });
      expect(overview.currentMeals.map((m) => m.id)).toEqual(["m1", "m2"]);
      expect(overview.recentNote?.note).toBe("Comi fora");
    }));
  it("Início: atenção, rascunhos e atividade de hoje só da própria nutricionista", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const mine = await createPatient(tx, a.id, { name: "Ana da A" });
      const other = await createPatient(tx, b.id, { name: "Bia da B" });
      const plan = await createPlan(tx, mine, a.id);
      await createPlan(tx, mine, a.id, { status: "draft" });
      const otherPlan = await createPlan(tx, other, b.id);
      const today = todayIn(APP_TIME_ZONE, new Date());
      await tx.insert(schema.checkIns).values([
        { patientId: mine.id, planId: plan.id, mealId: "m1", mealName: "Café da manhã", date: today, status: "followed" },
        { patientId: other.id, planId: otherPlan.id, mealId: "m1", mealName: "Café da manhã", date: today, status: "followed" },
      ]);

      const dash = await callerFor(tx, a).followUp.dashboard();
      expect(dash).toMatchObject({ hasPatients: true, hasActive: true, stats: { active: 1, drafts: 1, firstPlanDrafts: 0 } });
      expect(dash.drafts.map((d) => d.patientName)).toEqual(["Ana da A"]);
      expect(dash.today.map((e) => e.patient.name)).toEqual(["Ana da A"]);
      expect(dash.attention.every((e) => e.patient.id === mine.id)).toBe(true);

      const empty = await callerFor(tx, await createNutritionist(tx)).followUp.dashboard();
      expect(empty).toMatchObject({ hasPatients: false, attention: [], drafts: [], today: [] });
    }));

  it("busca global: pacientes e alimentos próprios só da própria nutricionista", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      await createPatient(tx, a.id, { name: "Joana Prado" });
      await createPatient(tx, b.id, { name: "Joana Alheia" });
      await tx.insert(schema.foods).values({ name: "Iogurte exclusivo", source: "nutritionist", status: "approved", ownerId: b.id, energyKcal: 60 });

      const caller = callerFor(tx, a);
      const result = await caller.followUp.search({ query: "joana" });
      expect(result.patients.map((p) => p.name)).toEqual(["Joana Prado"]);
      expect((await caller.followUp.search({ query: "iogurte exclusivo" })).foods).toEqual([]);
      expect((await callerFor(tx, b).followUp.search({ query: "iogurte exclusivo" })).foods[0]).toMatchObject({ source: "proprio", kcal: 60 });
      expect(await caller.followUp.search({ query: "  " })).toEqual({ patients: [], foods: [] });
      expect((await caller.followUp.search({ query: "arroz" })).foods.length).toBeGreaterThan(0);
    }));
});

describe.skipIf(!hasDb)("followUp.month", () => {
  afterAll(closeTestDb);

  it("soma todos os pacientes da própria nutricionista, sem anulados nem dias de outro mês", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const ana = await createPatient(tx, a.id, { name: "Ana da A" });
      const inactive = await createPatient(tx, a.id, { name: "Ivo Inativo", active: false });
      const other = await createPatient(tx, b.id, { name: "Bia da B" });
      const open = await createCarePackage(tx, ana);
      const closed = await createCarePackage(tx, ana, { closedAt: new Date() });
      const ofInactive = await createCarePackage(tx, inactive);
      const ofOther = await createCarePackage(tx, other);
      const voidedAt = new Date();
      const first = payment(open.id, "2026-03-01", 30000, { note: "Não aparece", createdAt: new Date("2026-03-01T12:00:00Z") });
      const sameDay = payment(closed.id, "2026-03-01", 20000, { method: "cash", createdAt: new Date("2026-03-01T13:00:00Z") });
      const refunded = payment(open.id, "2026-03-15", 5000, { kind: "refund" });
      const last = payment(ofInactive.id, "2026-03-31", 1000, { method: "card" });
      await tx
        .insert(schema.carePayments)
        .values([
          first,
          last,
          sameDay,
          refunded,
          payment(open.id, "2026-02-28", 7000),
          payment(open.id, "2026-04-01", 7000),
          payment(open.id, "2026-03-10", 7000, { voidedAt }),
          payment(ofOther.id, "2026-03-10", 9000),
        ]);
      await tx
        .insert(schema.careSessions)
        .values([
          session(ana.id, "2026-03-01", { packageId: open.id }),
          session(ana.id, "2026-03-31"),
          session(inactive.id, "2026-03-20", { packageId: ofInactive.id }),
          session(inactive.id, "2026-03-21", { outcome: "missed" }),
          session(ana.id, "2026-03-22", { voidedAt }),
          session(ana.id, "2026-02-28"),
          session(ana.id, "2026-04-01"),
          session(other.id, "2026-03-10", { packageId: ofOther.id }),
        ]);

      // Inteiro: prova também que não sai observação, contratação nem contato do paciente.
      expect(await callerFor(tx, a).followUp.month({ month: "2026-03" })).toEqual({
        hasPatients: true,
        summary: { ...EMPTY_SUMMARY, receivedCents: 46000, paidCents: 51000, refundedCents: 5000, sessionsDone: 3, sessionsMissed: 1, patientsSeen: 2 },
        payments: [
          { id: last.id, date: "2026-03-31", patientId: inactive.id, patientName: "Ivo Inativo", kind: "pagamento", method: "cartao", amountCents: 1000 },
          { id: refunded.id, date: "2026-03-15", patientId: ana.id, patientName: "Ana da A", kind: "devolucao", method: "pix", amountCents: 5000 },
          { id: sameDay.id, date: "2026-03-01", patientId: ana.id, patientName: "Ana da A", kind: "pagamento", method: "dinheiro", amountCents: 20000 },
          { id: first.id, date: "2026-03-01", patientId: ana.id, patientName: "Ana da A", kind: "pagamento", method: "pix", amountCents: 30000 },
        ],
        dueToday: null,
      });
    }));

  it("recebido fica negativo quando as devoluções passam dos pagamentos do mês", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const pkg = await createCarePackage(tx, await createPatient(tx, nutri.id));
      await tx
        .insert(schema.carePayments)
        .values([payment(pkg.id, "2026-02-10", 60000), payment(pkg.id, "2026-03-02", 10000), payment(pkg.id, "2026-03-05", 45000, { kind: "refund" })]);
      const { summary } = await callerFor(tx, nutri).followUp.month({ month: "2026-03" });
      expect(summary).toMatchObject({ paidCents: 10000, refundedCents: 45000, receivedCents: -35000 });
    }));

  it("planos publicados e pacientes novos pelo mês de São Paulo", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const other = await createNutritionist(tx);
      const [a, b, c, d, e] = [
        await createPatient(tx, nutri.id),
        await createPatient(tx, nutri.id, { active: false }),
        await createPatient(tx, nutri.id),
        await createPatient(tx, other.id),
        await createPatient(tx, nutri.id),
      ];
      // 23h30 do dia 31/03 e 0h do dia 01/04 em São Paulo.
      const lastNight = new Date("2026-04-01T02:30:00Z");
      const nextMonth = new Date("2026-04-01T03:00:00Z");
      await createPlan(tx, a, nutri.id, { status: "archived", publishedAt: new Date("2026-03-05T12:00:00Z") });
      await createPlan(tx, a, nutri.id, { publishedAt: new Date("2026-03-06T12:00:00Z") });
      await createPlan(tx, a, nutri.id, { status: "draft" });
      await createPlan(tx, b, nutri.id, { publishedAt: lastNight });
      await createPlan(tx, c, nutri.id, { publishedAt: nextMonth });
      await createPlan(tx, d, other.id, { publishedAt: lastNight });
      // Publicado em março e republicado em abril: o de março vira arquivado, mas conta nos dois meses.
      await createPlan(tx, e, nutri.id, { status: "archived", publishedAt: new Date("2026-03-10T12:00:00Z") });
      await createPlan(tx, e, nutri.id, { publishedAt: new Date("2026-04-10T12:00:00Z") });
      await setCreatedAt(tx, a, new Date("2026-03-01T03:00:00Z"));
      await setCreatedAt(tx, b, lastNight);
      await setCreatedAt(tx, c, nextMonth);
      await setCreatedAt(tx, d, lastNight);
      await setCreatedAt(tx, e, new Date("2026-02-10T12:00:00Z"));

      const caller = callerFor(tx, nutri);
      expect((await caller.followUp.month({ month: "2026-03" })).summary).toMatchObject({ plansPublished: 3, newPatients: 2 });
      expect((await caller.followUp.month({ month: "2026-04" })).summary).toMatchObject({ plansPublished: 2, newPatients: 1 });
    }));

  it("falta receber: só no mês atual e igual à lista de pacientes com valor a receber", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const other = await createNutritionist(tx);
      const active = await createPatient(tx, nutri.id);
      await createCarePackage(tx, active, { paidCents: 20000 });
      await createCarePackage(tx, active, { priceCents: 15000 });
      await createCarePackage(tx, await createPatient(tx, nutri.id, { active: false }), { paidCents: 50000 });
      await createCarePackage(tx, await createPatient(tx, nutri.id), { closedAt: new Date() });
      await createCarePackage(tx, await createPatient(tx, nutri.id), { paidCents: 60000 });
      await createCarePackage(tx, await createPatient(tx, other.id));

      const caller = callerFor(tx, nutri);
      const month = todayIn(APP_TIME_ZONE, new Date()).slice(0, 7);
      const { rows } = await caller.patients.list({ focus: "a-receber", situation: "todos" });
      const { dueToday } = await caller.followUp.month({ month });
      expect(dueToday).toEqual({ cents: 65000, patients: 2 });
      expect(dueToday).toEqual({ cents: rows.reduce((sum, r) => sum + r.dueCents, 0), patients: rows.length });
      expect((await caller.followUp.month({ month: addMonths(month, -1) })).dueToday).toBeNull();
    }));

  it("sem pacientes vem zerado; mês futuro ou inválido é recusado", () =>
    withRollback(async (tx) => {
      const caller = callerFor(tx, await createNutritionist(tx));
      const month = todayIn(APP_TIME_ZONE, new Date()).slice(0, 7);
      expect(await caller.followUp.month({ month })).toEqual({ hasPatients: false, summary: EMPTY_SUMMARY, payments: [], dueToday: { cents: 0, patients: 0 } });
      for (const bad of [addMonths(month, 1), "1999-12", "2026-13"]) {
        await expect(caller.followUp.month({ month: bad }), bad).rejects.toMatchObject({ code: "BAD_REQUEST" });
      }
    }));
});
