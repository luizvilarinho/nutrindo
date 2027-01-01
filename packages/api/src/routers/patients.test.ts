import { IMPORT_MAX_ROWS } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  callerFor,
  closeTestDb,
  createCarePackage,
  createNutritionist,
  createPatient,
  createProfile,
  createSubscription,
  createUser,
  hasDb,
  linkPatient,
  recordConversions,
  withRollback,
} from "../test/harness";

const DATA = {
  name: "Marina Lopes",
  email: "Marina.Lopes@Exemplo.test",
  phone: "11987654321",
  birthDate: "1990-03-15",
  sex: "F" as const,
  objective: "Emagrecimento",
  remoteCare: false,
};

describe.skipIf(!hasDb)("patients", () => {
  afterAll(closeTestDb);

  it("anônimo recebe UNAUTHORIZED e paciente recebe FORBIDDEN", () =>
    withRollback(async (tx) => {
      await expect(callerFor(tx, null).patients.count()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      const nutri = await createNutritionist(tx);
      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      await linkPatient(tx, await createPatient(tx, nutri.id), user);
      await expect(callerFor(tx, user).patients.list({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    }));

  it("create grava o e-mail em minúsculas e devolve o convite por link", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const { id, invite } = await callerFor(tx, nutri).patients.create({ data: DATA, invite: "link" });
      expect(invite).toMatchObject({ status: "pendente", emailSent: false });
      expect(invite?.url).toBe(`http://127.0.0.1:3200/convite/${invite?.token}`);
      const { patient, overview } = await callerFor(tx, nutri).patients.get({ id });
      expect(patient).toMatchObject({ email: "marina.lopes@exemplo.test", hideNumbers: false, invite: { status: "pendente", channel: "link" } });
      expect(overview.access).toBe("convite-pendente");
      expect(overview.plans.listStatus).toBe("sem-plano");
    }));

  it("create com e-mail repetido na mesma nutricionista responde CONFLICT", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      await callerFor(tx, nutri).patients.create({ data: DATA, invite: "nenhum" });
      await expect(callerFor(tx, nutri).patients.create({ data: { ...DATA, name: "Outra" }, invite: "nenhum" })).rejects.toMatchObject({
        code: "CONFLICT",
        message: "Já existe um paciente com este e-mail.",
      });
      // Outra nutricionista pode cadastrar o mesmo e-mail.
      const other = await createNutritionist(tx);
      await expect(callerFor(tx, other).patients.create({ data: DATA, invite: "nenhum" })).resolves.toMatchObject({ invite: null });
    }));

  it("list aplica busca, situação e ordem; count conta total e ativos", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      await createPatient(tx, nutri.id, { name: "Bruno Alves" });
      await createPatient(tx, nutri.id, { name: "Ana Souza" });
      await createPatient(tx, nutri.id, { name: "Carla Dias", active: false });
      const other = await createNutritionist(tx);
      await createPatient(tx, other.id, { name: "Ana de Outra" });

      const caller = callerFor(tx, nutri);
      const ativos = await caller.patients.list({});
      expect(ativos.rows.map((r) => r.name)).toEqual(["Ana Souza", "Bruno Alves"]);
      expect(ativos.inactivityDays).toBe(3);
      const todos = await caller.patients.list({ situation: "todos", query: "ana" });
      expect(todos.rows.map((r) => r.name)).toEqual(["Ana Souza"]);
      const inativos = await caller.patients.list({ situation: "inativos" });
      expect(inativos.rows.map((r) => r.name)).toEqual(["Carla Dias"]);
      const semConvite = await caller.patients.list({ access: "sem-convite" });
      expect(semConvite.rows).toHaveLength(2);
      expect(await caller.patients.count()).toEqual({ total: 3, active: 2 });
    }));

  it("list e get trazem o valor a receber e as consultas restantes só das contratações abertas", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const debtor = await createPatient(tx, nutri.id, { name: "Ana" });
      const clean = await createPatient(tx, nutri.id, { name: "Bia" });
      const inactive = await createPatient(tx, nutri.id, { name: "Caio", active: false });
      await createCarePackage(tx, debtor, { paidCents: 30000, sessions: 1 });
      await createCarePackage(tx, debtor, { kind: "single", sessionCount: 1, priceCents: 20000, sessions: 1 });
      await createCarePackage(tx, debtor, { closedAt: new Date() });
      await createCarePackage(tx, debtor, { voidedAt: new Date() });
      await createCarePackage(tx, inactive, { priceCents: 18000 });

      const caller = callerFor(tx, nutri);
      const all = await caller.patients.list({ situation: "todos" });
      expect(all.rows.map((r) => [r.name, r.dueCents])).toEqual([["Ana", 50000], ["Bia", 0], ["Caio", 18000]]);
      expect((await caller.patients.list({ focus: "a-receber" })).rows.map((r) => r.name)).toEqual(["Ana"]);
      expect((await caller.patients.list({ focus: "a-receber", situation: "todos" })).rows.map((r) => r.name)).toEqual(["Ana", "Caio"]);

      expect((await caller.patients.get({ id: debtor.id })).care).toEqual({ remaining: 3, total: 4, dueCents: 50000 });
      expect((await caller.patients.get({ id: clean.id })).care).toEqual({ remaining: 0, total: null, dueCents: 0 });
    }));

  it("get, update, setActive e setHideNumbers de paciente de outra nutricionista respondem NOT_FOUND", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const patient = await createPatient(tx, b.id);
      const caller = callerFor(tx, a);
      await expect(caller.patients.get({ id: patient.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.patients.update({ id: patient.id, data: DATA })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.patients.setActive({ id: patient.id, active: false })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.patients.setHideNumbers({ id: patient.id, hide: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.patients.get({ id: "nao-e-uuid" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));

  it("setActive grava a data, audita e reativa; setHideNumbers muda a visão do paciente", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const patient = await createPatient(tx, nutri.id);
      const caller = callerFor(tx, nutri);
      await caller.patients.setActive({ id: patient.id, active: false });
      const [row] = await tx.select().from(schema.patients).where(eq(schema.patients.id, patient.id));
      expect(row?.deactivatedAt).toBeInstanceOf(Date);
      await caller.patients.setActive({ id: patient.id, active: true });
      const events = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.patientId, patient.id));
      expect(events.map((e) => e.action).sort()).toEqual(["patient.deactivated", "patient.reactivated"]);

      await caller.patients.setHideNumbers({ id: patient.id, hide: true });
      expect((await caller.patients.get({ id: patient.id })).patient.hideNumbers).toBe(true);
    }));

  it("importBatch grava em lote, registra a importação e audita contagens", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const { created } = await callerFor(tx, nutri).patients.importBatch({
        fileName: "pacientes.csv",
        rows: [DATA, { ...DATA, name: "Rafael Lima", email: null }],
        rejectedRows: 1,
      });
      expect(created.map((c) => c.name)).toEqual(["Marina Lopes", "Rafael Lima"]);
      const [record] = await tx.select().from(schema.patientImports).where(eq(schema.patientImports.nutritionistId, nutri.id));
      expect(record).toMatchObject({ fileName: "pacientes.csv", totalRows: 3, acceptedRows: 2, rejectedRows: 1 });
      const events = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorUserId, nutri.id));
      expect(events).toMatchObject([{ action: "import.completed", metadata: { accepted: 2, rejected: 1 } }]);
    }));

  it("ativacao: só o 1º paciente da nutricionista dispara, com a origem dela", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      await tx.update(schema.nutritionists).set({ utmSource: "instagram" }).where(eq(schema.nutritionists.userId, nutri.id));
      const conversions = recordConversions();
      const caller = callerFor(tx, nutri, { conversions: conversions.track });
      const { id } = await caller.patients.create({ data: DATA, invite: "nenhum" });
      await caller.patients.create({ data: { ...DATA, name: "Rafael Lima", email: null }, invite: "nenhum" });
      await caller.patients.importBatch({ fileName: "a.csv", rows: [{ ...DATA, name: "Tiago", email: null }] });
      // Desativar todos e reativar não conta como 1º paciente.
      await caller.patients.setActive({ id, active: false });
      await caller.patients.setActive({ id, active: true });
      expect(conversions.events).toEqual([{ name: "ativacao", props: { tipo: "paciente", origem: "instagram" } }]);
    }));

  it("ativacao pela importação: o lote do 1º paciente dispara uma vez; sem origem é direto", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const conversions = recordConversions();
      const caller = callerFor(tx, nutri, { conversions: conversions.track });
      await caller.patients.importBatch({ fileName: "a.csv", rows: [DATA, { ...DATA, name: "Rafael Lima", email: null }] });
      await caller.patients.importBatch({ fileName: "b.csv", rows: [{ ...DATA, name: "Tiago", email: null }] });
      expect(conversions.events).toEqual([{ name: "ativacao", props: { tipo: "paciente", origem: "direto" } }]);

      // Paciente que já existia (inativo) também faz o próximo não ser o 1º.
      const other = await createNutritionist(tx);
      await createPatient(tx, other.id, { active: false });
      const otherEvents = recordConversions();
      await callerFor(tx, other, { conversions: otherEvents.track }).patients.create({ data: DATA, invite: "nenhum" });
      expect(otherEvents.events).toEqual([]);
    }));

  it("importBatch com linha inválida ou e-mail já cadastrado responde BAD_REQUEST sem gravar nada", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const caller = callerFor(tx, nutri);
      await expect(
        caller.patients.importBatch({ fileName: "a.csv", rows: [DATA, { ...DATA, email: "x@exemplo.test", name: "" }] }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await createPatient(tx, nutri.id, { email: "marina.lopes@exemplo.test" });
      await expect(caller.patients.importBatch({ fileName: "a.csv", rows: [{ ...DATA, name: "Nova" }] })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(await caller.patients.count()).toEqual({ total: 1, active: 1 });
    }));

  describe("limite da faixa no servidor", () => {
    async function withActive(tx: Parameters<typeof createPatient>[0], nutritionistId: string, n: number) {
      for (let i = 0; i < n; i++) await createPatient(tx, nutritionistId, { name: `Paciente ${i + 1}` });
    }

    it("na gratuita, com 10 ativos, recusa cadastrar e reativar; inativos não contam", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        const caller = callerFor(tx, nutri);
        await withActive(tx, nutri.id, 9);
        const inactive = await createPatient(tx, nutri.id, { active: false });
        await caller.patients.create({ data: DATA, invite: "nenhum" });
        await expect(caller.patients.create({ data: { ...DATA, name: "Décimo primeiro", email: null }, invite: "nenhum" })).rejects.toMatchObject({
          code: "BAD_REQUEST",
          message: "A faixa Inicial vai até 10 pacientes e você já tem 10. Mude de faixa ou desative pacientes que não atende mais.",
        });
        await expect(caller.patients.setActive({ id: inactive.id, active: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(await caller.patients.count()).toEqual({ total: 11, active: 10 });
      }));

    it("importação que passa do limite recusa o lote inteiro", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        const caller = callerFor(tx, nutri);
        await withActive(tx, nutri.id, 8);
        const rows = [1, 2, 3].map((i) => ({ ...DATA, name: `Importado ${i}`, email: null }));
        await expect(caller.patients.importBatch({ fileName: "a.csv", rows })).rejects.toMatchObject({
          code: "BAD_REQUEST",
          message: "São 3 pacientes, mas a faixa Inicial só comporta mais 2. Mude de faixa ou reduza o arquivo.",
        });
        expect(await caller.patients.count()).toEqual({ total: 8, active: 8 });
      }));

    it("na Essencial não há limite: importa mais de 100", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        await createSubscription(tx, nutri.id, { planId: "essencial" });
        const rows = Array.from({ length: 101 }, (_, i) => ({ ...DATA, name: `Importado ${i + 1}`, email: null }));
        const caller = callerFor(tx, nutri);
        await caller.patients.importBatch({ fileName: "a.csv", rows });
        expect(await caller.patients.count()).toEqual({ total: 101, active: 101 });
        await caller.patients.create({ data: DATA, invite: "nenhum" });
      }));

    it("na Essencial, a importação aceita até IMPORT_MAX_ROWS por arquivo e recusa um a mais", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        await createSubscription(tx, nutri.id, { planId: "essencial" });
        const rows = Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => ({ ...DATA, name: `Importado ${i + 1}`, email: null }));
        const caller = callerFor(tx, nutri);
        await expect(caller.patients.importBatch({ fileName: "a.csv", rows })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(await caller.patients.count()).toEqual({ total: 0, active: 0 });
        await caller.patients.importBatch({ fileName: "a.csv", rows: rows.slice(1) });
        expect(await caller.patients.count()).toEqual({ total: IMPORT_MAX_ROWS, active: IMPORT_MAX_ROWS });
      }));

    it("com assinatura ativa na Essencial, cadastra o 11º", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        await createSubscription(tx, nutri.id, { planId: "essencial" });
        await withActive(tx, nutri.id, 10);
        await expect(callerFor(tx, nutri).patients.create({ data: DATA, invite: "nenhum" })).resolves.toMatchObject({ invite: null });
      }));
  });
});
