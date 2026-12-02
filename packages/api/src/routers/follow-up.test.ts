import { APP_TIME_ZONE, addDays, todayIn } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createPlan, createProfile, createUser, hasDb, linkPatient, withRollback } from "../test/harness";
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
