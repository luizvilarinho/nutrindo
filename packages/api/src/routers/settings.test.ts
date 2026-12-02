import { afterAll, describe, expect, it } from "vitest";
import { callerFor, closeTestDb, createNutritionist, createPatient, createProfile, createUser, hasDb, linkPatient, withRollback } from "../test/harness";

describe.skipIf(!hasDb)("settings", () => {
  afterAll(closeTestDb);

  it("perfil e preferências salvam e voltam; o e-mail é o da conta", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx, { fullName: "Carla Nutri" });
      const caller = callerFor(tx, nutri);
      expect(await caller.settings.get()).toMatchObject({
        nutritionist: { name: "Carla Nutri", email: nutri.email, crnRegion: 3, crnNumber: "12345" },
        settings: { inactivityDays: 3, showNumbersByDefault: true },
        hasPassword: true,
      });
      await caller.settings.update({
        nutritionist: { name: "Carla Souza", phone: "(21) 98888-7777", crnRegion: 4, crnNumber: "5432" },
        settings: { inactivityDays: 5, showNumbersByDefault: false },
      });
      expect(await callerFor(tx, nutri).settings.get()).toMatchObject({
        nutritionist: { name: "Carla Souza", email: nutri.email, phone: "21988887777", crnRegion: 4, crnNumber: "5432" },
        settings: { inactivityDays: 5, showNumbersByDefault: false },
      });
      await expect(caller.settings.update({ settings: { inactivityDays: 40, showNumbersByDefault: true } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));

  it("paciente não lê nem grava; anônimo não entra", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const patient = await createPatient(tx, nutri.id);
      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      await linkPatient(tx, patient, user);
      await expect(callerFor(tx, user).settings.get()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, user).settings.update({ settings: { inactivityDays: 5, showNumbersByDefault: true } })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, null).settings.get()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));
});
