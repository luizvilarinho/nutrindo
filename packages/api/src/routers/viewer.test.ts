import { TERMS_VERSION } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  callerFor,
  closeTestDb,
  createNutritionist,
  createPatient,
  createUser,
  hasDb,
  linkPatient,
  withRollback,
} from "../test/harness";

const NUTRI_INPUT = {
  area: "nutritionist" as const,
  fullName: "Ana Souza",
  termsVersion: TERMS_VERSION,
  phone: "(11) 98765-4321",
  crnRegion: 3,
  crnNumber: "12345",
};

describe.skipIf(!hasDb)("viewer", () => {
  afterAll(closeTestDb);

  it("me sem perfil: profile null e nenhuma área", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const viewer = await callerFor(tx, user).viewer.me();
      expect(viewer).toMatchObject({ userId: user.id, email: user.email, profile: null, nutritionist: null, patientLinks: [], areas: [] });
    }));

  it("me de anônimo responde UNAUTHORIZED", () =>
    withRollback(async (tx) => {
      await expect(callerFor(tx, null).viewer.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));

  it("onboarding de paciente cria perfil e aceite LGPD, e audita", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const viewer = await callerFor(tx, user).viewer.completeOnboarding({
        area: "patient",
        fullName: "Marina Lopes",
        termsVersion: TERMS_VERSION,
      });
      expect(viewer.profile).toMatchObject({ fullName: "Marina Lopes", defaultArea: "patient", onboarded: true });
      expect(viewer.areas).toEqual(["patient"]);
      expect(viewer.nutritionist).toBeNull();

      const consents = await tx.select().from(schema.consents).where(eq(schema.consents.userId, user.id));
      expect(consents).toMatchObject([{ kind: "lgpd", patientId: null, termsVersion: TERMS_VERSION }]);
      const events = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorUserId, user.id));
      expect(events).toMatchObject([{ action: "consent.granted", actorArea: "patient" }]);
    }));

  it("onboarding de nutricionista grava CRN e telefone só com dígitos", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const viewer = await callerFor(tx, user).viewer.completeOnboarding(NUTRI_INPUT);
      expect(viewer.areas).toEqual(["nutritionist"]);
      expect(viewer.nutritionist).toEqual({
        name: "Ana Souza",
        email: user.email,
        phone: "11987654321",
        crnRegion: 3,
        crnNumber: "12345",
      });
    }));

  it("onboarding de nutricionista sem CRN responde BAD_REQUEST", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      await expect(
        callerFor(tx, user).viewer.completeOnboarding({ area: "nutritionist", fullName: "Ana Souza", termsVersion: TERMS_VERSION }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));

  it("repetir o onboarding não duplica nada", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const caller = callerFor(tx, user);
      await caller.viewer.completeOnboarding(NUTRI_INPUT);
      await caller.viewer.completeOnboarding({ ...NUTRI_INPUT, fullName: "Outro Nome" });

      const profiles = await tx.select().from(schema.profiles).where(eq(schema.profiles.id, user.id));
      const nutris = await tx.select().from(schema.nutritionists).where(eq(schema.nutritionists.userId, user.id));
      const consents = await tx.select().from(schema.consents).where(eq(schema.consents.userId, user.id));
      const events = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorUserId, user.id));
      expect(profiles).toHaveLength(1);
      expect(profiles[0]?.fullName).toBe("Ana Souza");
      expect(nutris).toHaveLength(1);
      expect(consents).toHaveLength(1);
      expect(events).toHaveLength(1);
    }));

  it("versão de termo errada responde BAD_REQUEST", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const error = await callerFor(tx, user)
        .viewer.completeOnboarding({ area: "patient", fullName: "Marina Lopes", termsVersion: "0.9" })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TRPCError);
      expect((error as TRPCError).code).toBe("BAD_REQUEST");
    }));

  it("nutricionista que também é paciente tem as duas áreas", () =>
    withRollback(async (tx) => {
      const other = await createNutritionist(tx, { fullName: "Beatriz Lima" });
      const nutri = await createNutritionist(tx);
      const patient = await createPatient(tx, other.id, { remoteCare: true });
      await linkPatient(tx, patient, nutri);

      const viewer = await callerFor(tx, nutri).viewer.me();
      expect(viewer.areas).toEqual(["nutritionist", "patient"]);
      expect(viewer.patientLinks).toEqual([
        {
          patientId: patient.id,
          nutritionistName: "Beatriz Lima",
          active: true,
          accepted: true,
          missingConsents: [],
          inviteToken: expect.any(String),
        },
      ]);
    }));

  it("vínculo sem TCLE aparece com o consentimento que falta", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const user = await createUser(tx);
      await tx.insert(schema.profiles).values({ id: user.id, fullName: "Rafael", defaultArea: "patient", onboardedAt: new Date() });
      const patient = await createPatient(tx, nutri.id, { remoteCare: true });
      await linkPatient(tx, patient, user, { consents: ["lgpd"] });

      const viewer = await callerFor(tx, user).viewer.me();
      expect(viewer.patientLinks[0]?.missingConsents).toEqual(["tcle"]);
    }));
});
