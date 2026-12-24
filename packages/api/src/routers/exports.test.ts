import { schema } from "@nutrindo/db";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createPlan, hasDb, withRollback } from "../test/harness";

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
});
