import { randomUUID } from "node:crypto";
import { parseCsv } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createCarePackage, createNutritionist, createPatient, createPlan, hasDb, withRollback } from "../test/harness";

const { auditEvents, invites } = schema;

describe.skipIf(!hasDb)("exports", () => {
  afterAll(closeTestDb);

  it("login antigo responde PRECONDITION_FAILED e não registra", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const old = { ...nutri, sessionSignedInAt: new Date(Date.now() - 20 * 60_000) };
      await expect(callerFor(tx, old).exports.full()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      await expect(callerFor(tx, { ...nutri, sessionSignedInAt: null }).exports.full()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      expect(await callerFor(tx, nutri).exports.recent()).toEqual([]);
    }));

  it("só traz os dados da própria nutricionista, sem token de convite, e entra nas recentes", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const mine = await createPatient(tx, a.id, { name: "Paciente da A" });
      const other = await createPatient(tx, b.id, { name: "Paciente da B" });
      await createPlan(tx, mine, a.id);
      await createPlan(tx, other, b.id);
      await tx.insert(invites).values({
        patientId: mine.id,
        nutritionistId: a.id,
        token: "token-secreto-da-exportacao",
        channel: "link",
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      const result = await callerFor(tx, a).exports.full();
      expect(result.filename).toMatch(/^nutrindo-exportacao-\d{4}-\d{2}-\d{2}\.zip$/);
      expect(result.files.map((f) => f.path)).toContain("pacientes.csv");
      const all = result.files.map((f) => f.content).join("\n");
      expect(all).toContain("Paciente da A");
      expect(all).not.toContain("Paciente da B");
      expect(all).not.toContain("token-secreto-da-exportacao");
      const json = JSON.parse(result.files.find((f) => f.path === "nutrindo.json")!.content);
      expect(json.pacientes).toHaveLength(1);
      expect(json.planos).toHaveLength(1);
      expect(json.convites[0]).toMatchObject({ status: "pendente" });

      const logged = await tx
        .select()
        .from(auditEvents)
        .where(and(eq(auditEvents.actorUserId, a.id), eq(auditEvents.action, "export.downloaded")));
      expect(logged).toHaveLength(1);
      expect(JSON.stringify(logged[0]!.metadata)).not.toContain("Paciente");
      expect(await callerFor(tx, a).exports.recent()).toHaveLength(1);
      expect(await callerFor(tx, b).exports.recent()).toEqual([]);
    }));

  it("plano com duas dietas leva os dias, o número de dietas e o fim", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const patient = await createPatient(tx, nutri.id);
      const days = [
        { id: "a", name: "Proteica", weekdays: [0, 1] },
        { id: "b", name: "Carboidrato", weekdays: [2] },
      ];
      await createPlan(tx, patient, nutri.id, { endsOn: "2027-01-31", content: { meals: [], days, generalNotes: "" } });

      const { files } = await callerFor(tx, nutri).exports.full();
      const [header, row] = files.find((f) => f.path === "planos.csv")!.content.replace(/^\uFEFF/, "").split(/\r?\n/);
      const names = header!.split(";");
      const values = row!.split(";");
      expect(values[names.indexOf("dietas")]).toBe("2");
      expect(values[names.indexOf("fim_do_plano")]).toBe("2027-01-31");
      expect(JSON.parse(files.find((f) => f.path === "nutrindo.json")!.content).planos[0].days).toEqual(days);
    }));

  it("contratações, pagamentos, consultas e dados para receber, sem o link de cobrança", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const caller = callerFor(tx, a);
      const patient = await createPatient(tx, a.id);
      const noCare = await createPatient(tx, a.id);
      await createCarePackage(tx, await createPatient(tx, b.id), { description: "Contratação da B", paidCents: 100, sessions: 1 });
      await caller.pix.save({ keyType: "telefone", key: "(11) 98765-4321", holderName: "Ana Ribeiro", city: "São Paulo" });
      const open = await createCarePackage(tx, patient, { priceCents: 150050, paidCents: 30000, sessions: 1 });
      const closed = await createCarePackage(tx, patient, { closedAt: new Date() });
      const { id: refundId } = await caller.care.addPayment({
        id: randomUUID(),
        patientId: patient.id,
        packageId: open.id,
        data: { kind: "devolucao", amountCents: 5000, paidOn: "2026-02-01", method: "transferencia", note: "acerto" },
      });
      await caller.care.voidPayment({ patientId: patient.id, paymentId: refundId });
      await caller.care.addSession({ id: randomUUID(), patientId: patient.id, data: { date: "2026-02-02", result: "falta" }, use: { kind: "nenhuma" } });
      const { token } = await caller.care.createCharge({ id: randomUUID(), patientId: patient.id, packageId: open.id, amountCents: 1000 });

      const { files } = await caller.exports.full();
      const all = files.map((f) => f.content).join("\n");
      expect(all).not.toContain(token);
      expect(all).not.toContain("Contratação da B");
      const table = (path: string) => {
        const [header, ...rows] = parseCsv(files.find((f) => f.path === path)!.content).rows;
        return rows.map((row) => Object.fromEntries(header!.map((h, i) => [h, row[i]])));
      };

      const packages = table("contratacoes.csv");
      expect(packages).toHaveLength(2);
      expect(packages.find((p) => p.id === open.id)).toMatchObject({
        paciente_id: patient.id,
        tipo: "pacote",
        consultas: "4",
        valor: "1500,50",
        pago: "300,00",
        devolvido: "0,00",
        falta_receber: "1200,50",
        restantes: "3",
        situacao: "andamento",
        encerrada_em: "",
      });
      expect(packages.find((p) => p.id === closed.id)).toMatchObject({ falta_receber: "", restantes: "", situacao: "encerrada" });
      const payments = table("pagamentos.csv");
      expect(payments).toHaveLength(2);
      expect(payments.find((p) => p.id === refundId)).toMatchObject({ contratacao_id: open.id, paciente_id: patient.id, tipo: "devolucao", valor: "50,00", forma: "transferencia", observacao: "acerto" });
      expect(payments.find((p) => p.id === refundId)!.anulado_em).not.toBe("");
      expect(table("consultas.csv").map((s) => [s.resultado, s.descontou])).toEqual([["realizada", "sim"], ["falta", "não"]]);
      expect(table("dados-para-receber.csv")).toEqual([{ tipo_chave: "telefone", chave: "'+5511987654321", nome: "Ana Ribeiro", cidade: "São Paulo" }]);

      const json = JSON.parse(files.find((f) => f.path === "nutrindo.json")!.content);
      expect(json.formato).toBe("nutrindo-exportacao/1");
      expect(json.contratacoes).toHaveLength(2);
      expect(json.pagamentos).toHaveLength(2);
      expect(json.consultas).toHaveLength(2);
      expect(json.dadosParaReceber).toMatchObject({ key: "+5511987654321" });
      expect(json.pacientes.map((p: { id: string }) => p.id)).toContain(noCare.id);

      const [logged] = await tx.select().from(auditEvents).where(and(eq(auditEvents.actorUserId, a.id), eq(auditEvents.action, "export.downloaded")));
      expect(logged!.metadata).toMatchObject({ packages: 2, payments: 2, sessions: 2 });
    }));
});
