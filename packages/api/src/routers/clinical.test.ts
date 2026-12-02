import type { GoalValues } from "@nutrindo/core";
import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createProfile, createUser, hasDb, linkPatient, withRollback } from "../test/harness";

const GOAL: GoalValues = {
  kcal: 1800,
  proteinG: 110,
  carbsG: 200,
  fatG: 60,
  fiberG: 25,
  macroInputMode: "pct",
  macroPct: { proteinG: 24.4, carbsG: 44.4, fatG: 31.2 },
  referenceWeightKg: 70,
  source: "manual",
};

const ANAMNESIS = {
  objectives: " Emagrecer ",
  routine: "Trabalha das 9h às 18h",
  physicalActivity: "",
  preferences: "",
  aversions: "",
  restrictions: "Lactose",
  professionalNotes: "",
};

describe.skipIf(!hasDb)("clinical", () => {
  afterAll(closeTestDb);

  it("posse: paciente de outra nutricionista responde NOT_FOUND; paciente e anônimo não chamam", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const patient = await createPatient(tx, b.id);
      const caller = callerFor(tx, a);
      await expect(caller.clinical.saveAnamnesis({ patientId: patient.id, data: ANAMNESIS })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.clinical.addAssessment({ patientId: patient.id, date: "2026-01-10", weightKg: "70", heightM: "1,70" })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(caller.clinical.saveGoal({ patientId: patient.id, values: GOAL })).rejects.toMatchObject({ code: "NOT_FOUND" });

      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      await linkPatient(tx, patient, user);
      await expect(callerFor(tx, user).clinical.saveGoal({ patientId: patient.id, values: GOAL })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, null).clinical.saveGoal({ patientId: patient.id, values: GOAL })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));

  it("anamnese (upsert), avaliação com vírgula e meta nova aparecem em patients.get", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const patient = await createPatient(tx, nutri.id);
      const caller = callerFor(tx, nutri);

      await caller.clinical.saveAnamnesis({ patientId: patient.id, data: ANAMNESIS });
      await caller.clinical.saveAnamnesis({ patientId: patient.id, data: { ...ANAMNESIS, aversions: "Coentro" } });
      await caller.clinical.addAssessment({ patientId: patient.id, date: "2026-01-10", weightKg: "72,4", heightM: "1,65" });
      await expect(caller.clinical.addAssessment({ patientId: patient.id, date: "2026-01-10", weightKg: "0", heightM: "1,65" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      // Data que não existe responde BAD_REQUEST (antes passava no zod e falhava no banco).
      for (const date of ["2026-02-30", "1999-99-99", "10/01/2026"]) {
        await expect(caller.clinical.addAssessment({ patientId: patient.id, date, weightKg: "72", heightM: "1,65" })).rejects.toMatchObject({
          code: "BAD_REQUEST",
        });
      }
      const first = await caller.clinical.saveGoal({ patientId: patient.id, values: GOAL });
      const second = await caller.clinical.saveGoal({ patientId: patient.id, values: { ...GOAL, kcal: 1600 } });

      const { patient: p } = await caller.patients.get({ id: patient.id });
      expect(p.anamnesis).toMatchObject({ objectives: "Emagrecer", aversions: "Coentro", restrictions: "Lactose" });
      expect(p.assessments).toMatchObject([{ date: "2026-01-10", weightKg: 72.4, heightM: 1.65 }]);
      expect(p.goals.map((g) => g.id)).toEqual([first.id, second.id]);
      expect(p.goals.at(-1)).toMatchObject({ kcal: 1600, macroPct: GOAL.macroPct, source: "manual" });
    }));
});
