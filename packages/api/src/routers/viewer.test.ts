import { TERMS_VERSION } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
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
  recordConversions,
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
      expect(viewer.areas).toEqual(["nutritionist", "patient"]);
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

  it("onboarding de nutricionista grava a origem normalizada e dispara cadastro_confirmado uma vez", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const conversions = recordConversions();
      const caller = callerFor(tx, user, { conversions: conversions.track });
      const capturedAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
      const origin = { source: "Instagram", medium: "paid_social", campaign: "Dezembro Nutri", content: null, capturedAt };
      await caller.viewer.completeOnboarding({ ...NUTRI_INPUT, origin });
      await caller.viewer.completeOnboarding({ ...NUTRI_INPUT, origin: { ...origin, source: "google" } });

      const [nutri] = await tx.select().from(schema.nutritionists).where(eq(schema.nutritionists.userId, user.id));
      expect(nutri).toMatchObject({
        utmSource: "instagram",
        utmMedium: "paid_social",
        utmCampaign: "dezembro_nutri",
        utmContent: null,
        utmCapturedAt: new Date(capturedAt),
      });
      expect(conversions.events).toEqual([{ name: "cadastro_confirmado", props: { origem: "instagram" } }]);
    }));

  it("origem inválida ou vencida não barra o onboarding e conta como direto", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const conversions = recordConversions();
      const expired = { source: "instagram", capturedAt: new Date(Date.now() - 40 * 86_400_000).toISOString() };
      await callerFor(tx, user, { conversions: conversions.track }).viewer.completeOnboarding({ ...NUTRI_INPUT, origin: expired });
      const [nutri] = await tx.select().from(schema.nutritionists).where(eq(schema.nutritionists.userId, user.id));
      expect(nutri).toMatchObject({ utmSource: null, utmCampaign: null, utmCapturedAt: null });
      expect(conversions.events).toEqual([{ name: "cadastro_confirmado", props: { origem: "direto" } }]);

      const other = await createUser(tx);
      const viewer = await callerFor(tx, other).viewer.completeOnboarding({
        ...NUTRI_INPUT,
        origin: { source: 123, capturedAt: "ontem" } as unknown as typeof expired,
      });
      expect(viewer.nutritionist).not.toBeNull();
    }));

  it("paciente não ganha origem nem evento de cadastro", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const conversions = recordConversions();
      await callerFor(tx, user, { conversions: conversions.track }).viewer.completeOnboarding({
        area: "patient",
        fullName: "Marina Lopes",
        termsVersion: TERMS_VERSION,
        origin: { source: "instagram", capturedAt: new Date().toISOString() },
      });
      expect(conversions.events).toEqual([]);
    }));

  it("falha no envio do evento não quebra o onboarding", () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const viewer = await callerFor(tx, user, {
        conversions: async () => {
          throw new Error("rede");
        },
      }).viewer.completeOnboarding(NUTRI_INPUT);
      expect(viewer.nutritionist).not.toBeNull();
      expect(warn).toHaveBeenCalledWith("Evento de conversão não enviado (Error).");
      warn.mockRestore();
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

  it("nutricionista sem vínculo tem a área do paciente vazia, sem acesso às procedures de paciente", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const caller = callerFor(tx, nutri);
      const viewer = await caller.viewer.me();
      expect(viewer.areas).toEqual(["nutritionist", "patient"]);
      expect(viewer.patientLinks).toEqual([]);
      expect((await caller.patientArea.home()).state).toBe("sem-vinculo");
      expect((await caller.patientArea.profile()).patientId).toBeNull();
      await expect(caller.patientArea.progress({ month: "2026-01" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }));

  it("nutricionista paciente de outro: cada área mostra só os próprios dados", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx, { fullName: "Ana Nutri" });
      const b = await createNutritionist(tx, { fullName: "Bia Nutri" });
      await createPatient(tx, a.id, { name: "Paciente da Ana" });
      const asPatientOfB = await createPatient(tx, b.id, { name: "Ana Nutri" });
      await linkPatient(tx, asPatientOfB, a);
      const plan = await createPlan(tx, asPatientOfB, b.id);

      const caller = callerFor(tx, a);
      const home = await caller.patientArea.home();
      expect(home).toMatchObject({ state: "ok", nutritionistName: "Bia Nutri" });
      expect(home.plan?.id).toBe(plan.id);
      const list = await caller.patients.list({ situation: "todos" });
      expect(list.rows.map((r) => r.name)).toEqual(["Paciente da Ana"]);
    }));

  it("paciente comum, com ou sem vínculo, só tem a área do paciente e não chama procedure de nutricionista", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const alone = await createUser(tx);
      await createProfile(tx, alone, { defaultArea: "patient" });
      const linked = await createUser(tx);
      await createProfile(tx, linked, { defaultArea: "patient" });
      await linkPatient(tx, await createPatient(tx, nutri.id), linked);

      for (const user of [alone, linked]) {
        const caller = callerFor(tx, user);
        const viewer = await caller.viewer.me();
        expect(viewer.areas).toEqual(["patient"]);
        expect(viewer.nutritionist).toBeNull();
        await expect(caller.patients.count()).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(caller.settings.get()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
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
