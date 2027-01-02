import { addDays, APP_TIME_ZONE, todayIn, weekdayIndex, type Meal } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  callerFor,
  closeTestDb,
  createNutritionist,
  createPatient,
  createPlan,
  createProfile,
  createUser,
  hasDb,
  linkPatient,
  withRollback,
} from "../test/harness";

const { planReads } = schema;

/** Nutricionista, paciente com conta e vínculo aceito, e o plano publicado há 3 dias. */
async function setup(tx: Database, opts: { active?: boolean; remoteCare?: boolean; consents?: ("lgpd" | "tcle")[] } = {}) {
  const nutri = await createNutritionist(tx, { fullName: "Carla Nutri" });
  const patient = await createPatient(tx, nutri.id, { name: "Marina Lima", active: opts.active, remoteCare: opts.remoteCare });
  const user = await createUser(tx);
  await createProfile(tx, user, { defaultArea: "patient" });
  await linkPatient(tx, patient, user, opts.consents ? { consents: opts.consents } : {});
  const plan = await createPlan(tx, patient, nutri.id);
  return { nutri, patient, user, plan, caller: callerFor(tx, user) };
}

describe.skipIf(!hasDb)("patientArea", () => {
  afterAll(closeTestDb);

  it("sem vínculo: estado vazio no início e no perfil; mutações FORBIDDEN", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      await createProfile(tx, user, { fullName: "Paula Sozinha", defaultArea: "patient" });
      const caller = callerFor(tx, user);
      expect(await caller.patientArea.home()).toMatchObject({ state: "sem-vinculo", patientName: "Paula Sozinha", plan: null });
      expect(await caller.patientArea.profile()).toMatchObject({ patientId: null, name: "Paula Sozinha", nutritionist: null });
      await expect(caller.patientArea.progress({ month: "2026-12" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.patientArea.checkIn.setNote({ id: crypto.randomUUID(), note: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }));

  it("plano vigente, leitura, check-in de hoje, comentário e progresso", () =>
    withRollback(async (tx) => {
      const { patient, plan, caller } = await setup(tx);
      const home = await caller.patientArea.home();
      expect(home).toMatchObject({ state: "ok", patientName: "Marina Lima", nutritionistName: "Carla Nutri", hideNumbers: false });
      expect(home.plan?.id).toBe(plan.id);

      await caller.patientArea.markPlanRead({ planId: plan.id });
      await caller.patientArea.markPlanRead({ planId: plan.id });
      const reads = await tx.select().from(planReads).where(and(eq(planReads.planId, plan.id), eq(planReads.patientId, patient.id)));
      expect(reads).toHaveLength(1);

      const first = await caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m1", status: "segui" });
      const again = await caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m1", status: "parcial" });
      expect(again.id).toBe(first.id);
      await caller.patientArea.checkIn.setNote({ id: first.id, note: "  Troquei o pão  " });
      const today = (await caller.patientArea.home()).checkInsToday;
      expect(today).toHaveLength(1);
      expect(today[0]).toMatchObject({ mealId: "m1", mealName: "Café da manhã", status: "parcial", note: "Troquei o pão" });

      const yesterday = addDays(todayIn(APP_TIME_ZONE, new Date()), -1);
      await caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m2", status: "nao", date: yesterday });
      const progress = await caller.patientArea.progress({ month: yesterday.slice(0, 7) });
      expect(progress.hasCheckIns).toBe(true);
      expect(progress.week).toHaveLength(7);
      expect(progress.checkIns.map((c) => c.date)).toContain(yesterday);
      expect(progress.days.find((d) => d.date === yesterday)?.status).toBe("miss");
      expect(progress.adherence30.checkIns).toBe(2);
    }));

  it("dietas por dia: só registra a refeição da dieta daquele dia; dia sem dieta fica neutro", () =>
    withRollback(async (tx) => {
      const { nutri, patient, plan: old, caller } = await setup(tx);
      await tx.update(schema.plans).set({ status: "archived", archivedAt: new Date() }).where(eq(schema.plans.id, old.id));
      const today = todayIn(APP_TIME_ZONE, new Date());
      const [d1, d2] = [addDays(today, -1), addDays(today, -2)];
      const meal = (id: string, dayId: string): Meal => ({ id, dayId, name: id, time: "00:00", items: [], notes: "", options: [] });
      const endsOn = addDays(today, 5);
      // Hoje: dieta "a"; ontem: dieta "b"; anteontem: sem dieta.
      const plan = await createPlan(tx, patient, nutri.id, {
        endsOn,
        content: {
          days: [
            { id: "a", name: "A", weekdays: [weekdayIndex(today)] },
            { id: "b", name: "B", weekdays: [weekdayIndex(d1)] },
          ],
          meals: [meal("ma", "a"), meal("mb", "b")],
          generalNotes: "",
        },
      });
      const upsert = (mealId: string, date?: string) => caller.patientArea.checkIn.upsert({ planId: plan.id, mealId, status: "segui", date });
      await upsert("ma");
      await expect(upsert("mb")).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await upsert("mb", d1);
      await expect(upsert("ma", d1)).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(upsert("ma", d2)).rejects.toMatchObject({ code: "BAD_REQUEST" });

      expect((await caller.patientArea.home()).plan).toMatchObject({ endsOn, days: [{ id: "a" }, { id: "b" }] });
      const { days } = await caller.patientArea.progress({ month: d2.slice(0, 7) });
      expect(days.find((d) => d.date === d2)?.status).toBe("off");
      const calendar = await callerFor(tx, nutri).followUp.calendar({ patientId: patient.id, month: d2.slice(0, 7) });
      expect(calendar.find((d) => d.date === d2)?.status).toBe("off");
      const { overview } = await callerFor(tx, nutri).patients.get({ id: patient.id });
      expect(overview.currentDays).toHaveLength(2);
      expect(overview.currentMeals).toMatchObject([{ id: "ma", dayId: "a" }, { id: "mb", dayId: "b" }]);
      expect(overview.adherence7).toMatchObject({ expected: 2, totalDays: 2, daysWithCheckIn: 2 });
    }));

  it("editar e republicar mantém os registros do dia e dos dias anteriores", () =>
    withRollback(async (tx) => {
      const { nutri, patient, plan, caller } = await setup(tx);
      const nutriCaller = callerFor(tx, nutri);
      const today = todayIn(APP_TIME_ZONE, new Date());
      const yesterday = addDays(today, -1);
      await caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m1", status: "segui" });
      await caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m1", status: "segui", date: yesterday });
      const registered = async () => (await nutriCaller.patients.get({ id: patient.id })).overview.adherence7.checkIns;
      const before = await registered();

      const [src] = await tx.select().from(schema.plans).where(eq(schema.plans.id, plan.id));
      const { id } = await nutriCaller.plans.edit({ planId: plan.id });
      // A edição tira o almoço e inclui uma ceia; publicada direto, porque as refeições do teste não têm alimentos.
      const [cafe, almoco] = src!.content.meals;
      await tx.update(schema.plans).set({ status: "archived", archivedAt: new Date() }).where(eq(schema.plans.id, plan.id));
      const [draft] = await tx.select().from(schema.plans).where(eq(schema.plans.id, id));
      expect(draft!.content.meals.map((m) => m.id)).toEqual(["m1", "m2"]);
      await tx
        .update(schema.plans)
        .set({ status: "published", publishedAt: new Date(), content: { generalNotes: "", meals: [cafe!, { ...almoco!, id: "ceia", name: "Ceia" }] } })
        .where(eq(schema.plans.id, id));

      const home = await caller.patientArea.home();
      expect(home.plan?.id).toBe(id);
      expect(home.checkInsToday.map((c) => c.mealId)).toEqual(["m1"]);
      await caller.patientArea.checkIn.upsert({ planId: id, mealId: "m1", status: "parcial" });
      await caller.patientArea.checkIn.upsert({ planId: id, mealId: "m1", status: "nao", date: yesterday });
      expect(await registered()).toBe(before);
      const { openDays } = await caller.patientArea.progress({ month: today.slice(0, 7) });
      expect(openDays.map((d) => d.mealIds)).toEqual([["m1"], ["m1"], ["m1"]]);
      // Ontem a ceia não existia.
      await expect(caller.patientArea.checkIn.upsert({ planId: id, mealId: "ceia", status: "segui", date: yesterday })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await caller.patientArea.checkIn.upsert({ planId: id, mealId: "ceia", status: "segui" });
    }));

  it("plano tirado do ar: o paciente fica sem plano e os dias seguintes não contam como falta", () =>
    withRollback(async (tx) => {
      const { nutri, patient, plan, caller } = await setup(tx);
      const today = todayIn(APP_TIME_ZONE, new Date());
      expect((await caller.patientArea.home()).hadPlan).toBe(false);
      await tx.update(schema.plans).set({ status: "archived", archivedAt: new Date(Date.now() - 2 * 86_400_000) }).where(eq(schema.plans.id, plan.id));
      expect(await caller.patientArea.home()).toMatchObject({ state: "ok", plan: null, hadPlan: true });
      const status = async (date: string) => (await caller.patientArea.progress({ month: date.slice(0, 7) })).days.find((d) => d.date === date)?.status;
      expect(await status(addDays(today, -2))).toBe("empty");
      expect(await status(addDays(today, -1))).toBe("off");

      // Com um plano novo hoje, ontem continua sem plano: não aceita registro nem entra nas refeições previstas.
      const next = await createPlan(tx, patient, nutri.id, { publishedAt: new Date() });
      expect(await status(addDays(today, -1))).toBe("off");
      const { openDays } = await caller.patientArea.progress({ month: today.slice(0, 7) });
      expect(openDays[0]).toEqual({ date: addDays(today, -1), mealIds: [] });
      await expect(
        caller.patientArea.checkIn.upsert({ planId: next.id, mealId: "m1", status: "segui", date: addDays(today, -1) }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));

  it("editar o plano não muda o que era previsto antes; dias sem plano e folgas antigas ficam neutros no Resumo", () =>
    withRollback(async (tx) => {
      const { nutri, patient, plan } = await setup(tx);
      const nutriCaller = callerFor(tx, nutri);
      const today = todayIn(APP_TIME_ZONE, new Date());
      const at = (days: number) => new Date(Date.now() - days * 86_400_000);
      const [src] = await tx.select().from(schema.plans).where(eq(schema.plans.id, plan.id));
      const [cafe] = src!.content.meals;
      await tx.delete(schema.plans).where(eq(schema.plans.id, plan.id));
      const meal = (id: string, dayId?: string) => ({ ...cafe!, id, name: id, time: "00:00", ...(dayId && { dayId }) });
      const create = (publishedAt: Date, archivedAt: Date | null, content: NonNullable<typeof src>["content"]) =>
        tx.insert(schema.plans).values({ ...src!, id: crypto.randomUUID(), status: archivedAt ? "archived" : "published", publishedAt, archivedAt, content });
      const overview = async () => (await nutriCaller.patients.get({ id: patient.id })).overview;

      // Dieta por dia só em um dia da semana (o de 8 dias atrás), tirada do ar há 5 dias.
      const weekday = weekdayIndex(addDays(today, -8));
      await create(at(10), at(5), { generalNotes: "", days: [{ id: "a", name: "A", weekdays: [weekday] }], meals: [meal("m1", "a")] });
      let off = (await overview()).datesOff;
      expect(off).not.toContain(addDays(today, -8));
      expect(off).toContain(addDays(today, -7));
      expect(off).toContain(addDays(today, -2));

      // Versão de uma refeição por dia há 3 dias; hoje, editada para três.
      await create(at(3), at(0), { generalNotes: "", meals: [meal("m1")] });
      const before = (await overview()).adherence7.expected;
      await create(new Date(), null, { generalNotes: "", meals: [meal("m1"), meal("m2"), meal("m3")] });
      const after = await overview();
      expect(before).toBe(4);
      expect(after.adherence7.expected).toBe(before + 2);
      off = after.datesOff;
      expect(off).toContain(addDays(today, -4));
      expect(off).not.toContain(addDays(today, -3));
    }));

  it("telefone do nutricionista vai para o paciente; sem telefone, nulo", () =>
    withRollback(async (tx) => {
      const { nutri, caller } = await setup(tx);
      const set = (contactPhone: string | null) => tx.update(schema.nutritionists).set({ contactPhone }).where(eq(schema.nutritionists.userId, nutri.id));
      await set("11987654321");
      expect((await caller.patientArea.home()).nutritionistPhone).toBe("11987654321");
      await set(null);
      expect((await caller.patientArea.home()).nutritionistPhone).toBeNull();
    }));

  it("recusa refeição inexistente, dia fora da janela e plano arquivado", () =>
    withRollback(async (tx) => {
      const { nutri, patient, plan, caller } = await setup(tx);
      const today = todayIn(APP_TIME_ZONE, new Date());
      await expect(caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m9", status: "segui" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m1", status: "segui", date: addDays(today, 1) })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      await expect(caller.patientArea.checkIn.upsert({ planId: plan.id, mealId: "m1", status: "segui", date: addDays(today, -4) })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      const archived = await createPlan(tx, patient, nutri.id, { status: "archived" });
      await expect(caller.patientArea.checkIn.upsert({ planId: archived.id, mealId: "m1", status: "segui" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      const draft = await createPlan(tx, patient, nutri.id, { status: "draft" });
      await expect(caller.patientArea.markPlanRead({ planId: draft.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("paciente não marca leitura, registra nem comenta no plano de outro paciente", () =>
    withRollback(async (tx) => {
      const a = await setup(tx);
      const b = await setup(tx);
      const checkIn = await b.caller.patientArea.checkIn.upsert({ planId: b.plan.id, mealId: "m1", status: "segui" });
      await expect(a.caller.patientArea.markPlanRead({ planId: b.plan.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(a.caller.patientArea.checkIn.upsert({ planId: b.plan.id, mealId: "m1", status: "segui" })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(a.caller.patientArea.checkIn.setNote({ id: checkIn.id, note: "oi" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("desativado ou sem aceite: início bloqueado e mutações FORBIDDEN", () =>
    withRollback(async (tx) => {
      const off = await setup(tx, { active: false });
      expect(await off.caller.patientArea.home()).toMatchObject({ state: "bloqueado", block: { reason: "inativo", inviteToken: null }, plan: null });
      await expect(off.caller.patientArea.markPlanRead({ planId: off.plan.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(off.caller.patientArea.checkIn.upsert({ planId: off.plan.id, mealId: "m1", status: "segui" })).rejects.toMatchObject({ code: "FORBIDDEN" });

      const tcle = await setup(tx, { remoteCare: true, consents: ["lgpd"] });
      const home = await tcle.caller.patientArea.home();
      expect(home).toMatchObject({ state: "bloqueado", block: { reason: "sem-aceite" } });
      expect(home.block?.inviteToken).toBeTruthy();
      await expect(tcle.caller.patientArea.progress({ month: "2026-12" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await tcle.caller.patientArea.profile()).toMatchObject({ patientId: null, nutritionist: null });
    }));

  it("perfil com nutricionista e termos do vínculo; nutricionista não chama as mutações; anônimo não entra", () =>
    withRollback(async (tx) => {
      const { nutri, plan, caller } = await setup(tx, { remoteCare: true });
      const profile = await caller.patientArea.profile();
      expect(profile.nutritionist).toMatchObject({ name: "Carla Nutri", crnRegion: 3 });
      expect(profile.consents.map((c) => c.kind).sort()).toEqual(["lgpd", "tcle"]);
      await expect(callerFor(tx, nutri).patientArea.markPlanRead({ planId: plan.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, null).patientArea.home()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));
});
