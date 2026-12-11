import { TERMS_VERSION } from "@nutrindo/core";
import { createCallerFactory } from "../trpc";
import { appRouter } from "../root";
import { schema, type Database } from "@nutrindo/db";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { EmailSender } from "../email";
import { EMAIL_INVITES_PER_HOUR, INVITE_EMAIL_SUBJECT, OPEN_INVITE_TTL_DAYS } from "./invites";
import { callerFor, closeTestDb, createNutritionist, createPatient, createProfile, createUser, hasDb, withRollback } from "../test/harness";

const ACCEPT = { termsVersion: TERMS_VERSION, acceptTcle: false };

/** Convite pendente criado pela própria API. */
async function invite(tx: Database, opts: { email?: string | null; remoteCare?: boolean } = {}) {
  const nutri = await createNutritionist(tx, { fullName: "Ana Souza" });
  const patient = await createPatient(tx, nutri.id, {
    name: "Marina Lopes",
    email: opts.email === undefined ? "marina@exemplo.test" : opts.email,
    remoteCare: opts.remoteCare,
  });
  const result = await callerFor(tx, nutri).invites.create({ patientId: patient.id, channel: "link" });
  return { nutri, patient, token: result.token };
}

describe.skipIf(!hasDb)("invites", () => {
  afterAll(closeTestDb);

  it("create gera token de 43 caracteres, revoga o pendente anterior e audita", () =>
    withRollback(async (tx) => {
      const { nutri, patient, token } = await invite(tx);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const second = await callerFor(tx, nutri).invites.create({ patientId: patient.id, channel: "link" });
      const rows = await tx.select().from(schema.invites).where(eq(schema.invites.patientId, patient.id));
      expect(rows.map((r) => [r.token === token ? "antigo" : "novo", r.status]).sort()).toEqual([
        ["antigo", "revoked"],
        ["novo", "pending"],
      ]);
      expect(second.expiresAt > new Date(Date.now() + 29 * 86_400_000).toISOString()).toBe(true);
      const events = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.patientId, patient.id));
      expect(events.filter((e) => e.action === "invite.created")).toHaveLength(2);
    }));

  it("canal e-mail envia o link pelo EmailSender; falha no envio não desfaz o convite", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx, { fullName: "Ana Souza" });
      const patient = await createPatient(tx, nutri.id, { name: "Marina Lopes", email: "marina@exemplo.test" });
      const sent: { to: string; subject: string; text: string }[] = [];
      const ok: EmailSender = { send: async (m) => void sent.push(m) };
      const caller = (email: EmailSender) =>
        createCallerFactory(appRouter)({ db: tx, user: nutri, appUrl: "http://127.0.0.1:3200", email, billing: null });

      const result = await caller(ok).invites.create({ patientId: patient.id, channel: "email" });
      expect(result.emailSent).toBe(true);
      expect(sent[0]?.to).toBe("marina@exemplo.test");
      expect(sent[0]?.text).toContain(`http://127.0.0.1:3200/convite/${result.token}`);
      expect(sent[0]?.text).toContain("Ana Souza");

      const failing: EmailSender = { send: async () => Promise.reject(new Error("smtp")) };
      const again = await caller(failing).invites.create({ patientId: patient.id, channel: "email" });
      expect(again.emailSent).toBe(false);
      const [row] = await tx.select().from(schema.invites).where(eq(schema.invites.token, again.token));
      expect(row?.status).toBe("pending");
      // O assunto é fixo: o nome digitado pela nutricionista fica só no corpo.
      expect(new Set(sent.map((m) => m.subject))).toEqual(new Set([INVITE_EMAIL_SUBJECT]));
    }));

  it("convite por e-mail acima do limite da hora responde BAD_REQUEST; pelo link continua", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const patient = await createPatient(tx, nutri.id, { email: "limite@exemplo.test" });
      await tx.insert(schema.auditEvents).values(
        Array.from({ length: EMAIL_INVITES_PER_HOUR }, (_, i) => ({
          actorUserId: nutri.id,
          actorArea: "nutritionist" as const,
          action: "invite.created",
          resourceType: "invite",
          resourceId: `antigo-${i}`,
          metadata: { channel: "email" },
        })),
      );
      const caller = callerFor(tx, nutri);
      await expect(caller.invites.create({ patientId: patient.id, channel: "email" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(caller.invites.create({ patientId: patient.id, channel: "link" })).resolves.toMatchObject({ status: "pendente" });
    }));

  it("convite de paciente sem e-mail vale por menos tempo", () =>
    withRollback(async (tx) => {
      const { token } = await invite(tx, { email: null });
      const [row] = await tx.select().from(schema.invites).where(eq(schema.invites.token, token));
      const days = (row!.expiresAt.getTime() - row!.createdAt.getTime()) / 86_400_000;
      expect(days).toBeCloseTo(OPEN_INVITE_TTL_DAYS);
    }));

  it("create, revoke e queue de paciente de outra nutricionista respondem NOT_FOUND", () =>
    withRollback(async (tx) => {
      const { patient } = await invite(tx);
      const other = await createNutritionist(tx);
      const caller = callerFor(tx, other);
      await expect(caller.invites.create({ patientId: patient.id, channel: "link" })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.invites.revoke({ patientId: patient.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(caller.invites.queue({ patientIds: [patient.id] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));

  it("queue devolve só os pendentes válidos, na ordem pedida", () =>
    withRollback(async (tx) => {
      const { nutri, patient, token } = await invite(tx);
      const without = await createPatient(tx, nutri.id, { name: "Sem convite" });
      const queue = await callerFor(tx, nutri).invites.queue({ patientIds: [without.id, patient.id] });
      expect(queue).toEqual([{ patientId: patient.id, name: "Marina Lopes", phone: null, token }]);
    }));

  it("preview não expõe o e-mail inteiro nem dado clínico; token inexistente é inválido", () =>
    withRollback(async (tx) => {
      const { token } = await invite(tx, { remoteCare: true });
      const preview = await callerFor(tx, null).invites.preview({ token });
      expect(preview).toMatchObject({
        state: "pendente",
        patientFirstName: "Marina",
        maskedEmail: "m•••@exemplo.test",
        remoteCare: true,
        emailRequired: true,
        wrongAccount: false,
        nutritionist: { name: "Ana Souza", crnRegion: 3, crnNumber: "12345" },
      });
      expect(JSON.stringify(preview)).not.toContain("marina@exemplo.test");
      expect(JSON.stringify(preview)).not.toContain("Lopes");
      expect((await callerFor(tx, null).invites.preview({ token: "nao-existe" })).state).toBe("invalido");

      const other = await createUser(tx, { email: "outra@exemplo.test" });
      expect((await callerFor(tx, other).invites.preview({ token })).wrongAccount).toBe(true);
    }));

  it("accept liga a conta, grava LGPD e TCLE, cria o perfil e audita", () =>
    withRollback(async (tx) => {
      const { patient, token } = await invite(tx, { remoteCare: true });
      const user = await createUser(tx, { email: "marina@exemplo.test" });
      await expect(callerFor(tx, user).invites.accept({ token, ...ACCEPT })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(await callerFor(tx, user).invites.accept({ token, termsVersion: TERMS_VERSION, acceptTcle: true })).toEqual({ patientId: patient.id });

      const viewer = await callerFor(tx, user).viewer.me();
      expect(viewer.areas).toEqual(["patient"]);
      expect(viewer.patientLinks).toMatchObject([{ patientId: patient.id, accepted: true, active: true, missingConsents: [] }]);
      const kinds = await tx.select({ kind: schema.consents.kind, patientId: schema.consents.patientId }).from(schema.consents).where(eq(schema.consents.userId, user.id));
      expect(kinds).toHaveLength(3);
      const actions = (await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorUserId, user.id))).map((e) => e.action);
      expect(actions.filter((a) => a === "invite.accepted")).toHaveLength(1);
      expect(actions.filter((a) => a === "consent.granted")).toHaveLength(3);

      // Repetir pela mesma conta não duplica nada.
      await callerFor(tx, user).invites.accept({ token, termsVersion: TERMS_VERSION, acceptTcle: true });
      expect(await tx.select().from(schema.consents).where(eq(schema.consents.userId, user.id))).toHaveLength(3);
      expect((await callerFor(tx, null).invites.preview({ token })).state).toBe("aceito");
    }));

  it("accept repetido completa o TCLE que faltava", () =>
    withRollback(async (tx) => {
      const { nutri, patient, token } = await invite(tx);
      const user = await createUser(tx, { email: "marina@exemplo.test" });
      await callerFor(tx, user).invites.accept({ token, ...ACCEPT });
      await callerFor(tx, nutri).patients.update({
        id: patient.id,
        data: { name: "Marina Lopes", email: "marina@exemplo.test", phone: null, birthDate: null, sex: null, objective: "", remoteCare: true },
      });
      expect((await callerFor(tx, user).viewer.me()).patientLinks[0]?.missingConsents).toEqual(["tcle"]);
      await callerFor(tx, user).invites.accept({ token, termsVersion: TERMS_VERSION, acceptTcle: true });
      expect((await callerFor(tx, user).viewer.me()).patientLinks[0]?.missingConsents).toEqual([]);
    }));

  it("accept com e-mail diferente mostra o e-mail mascarado; outra conta não aceita convite já usado", () =>
    withRollback(async (tx) => {
      const { token } = await invite(tx);
      const stranger = await createUser(tx, { email: "outra@exemplo.test" });
      await expect(callerFor(tx, stranger).invites.accept({ token, ...ACCEPT })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Este convite foi enviado para m•••@exemplo.test; entre com esse e-mail.",
      });
      const owner = await createUser(tx, { email: "marina@exemplo.test" });
      await callerFor(tx, owner).invites.accept({ token, ...ACCEPT });
      await expect(callerFor(tx, stranger).invites.accept({ token, ...ACCEPT })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Este convite já foi aceito.",
      });
    }));

  it("paciente sem e-mail passa a usar o e-mail da conta", () =>
    withRollback(async (tx) => {
      const { patient, token } = await invite(tx, { email: null });
      const user = await createUser(tx, { email: "nova@exemplo.test" });
      await createProfile(tx, user, { defaultArea: "patient" });
      await callerFor(tx, user).invites.accept({ token, ...ACCEPT });
      const [row] = await tx.select().from(schema.patients).where(eq(schema.patients.id, patient.id));
      expect(row).toMatchObject({ email: "nova@exemplo.test", userId: user.id });
    }));

  it("nutricionista se cadastra como paciente de si mesmo e aceita o convite na mesma conta", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx, { fullName: "Ana Souza" });
      const caller = callerFor(tx, nutri);
      const data = { name: "Ana Souza", email: nutri.email, phone: null, birthDate: null, sex: null, objective: "", remoteCare: true };
      const { id, invite } = await caller.patients.create({ data, invite: "link" });
      const token = invite!.token;

      expect((await caller.invites.preview({ token })).wrongAccount).toBe(false);
      // As regras de aceite continuam: o TCLE do atendimento a distância é obrigatório.
      await expect(caller.invites.accept({ token, ...ACCEPT })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(await caller.invites.accept({ token, termsVersion: TERMS_VERSION, acceptTcle: true })).toEqual({ patientId: id });

      const viewer = await caller.viewer.me();
      expect(viewer.areas).toEqual(["nutritionist", "patient"]);
      expect(viewer.profile?.defaultArea).toBe("nutritionist");
      expect(viewer.patientLinks).toMatchObject([{ patientId: id, nutritionistName: "Ana Souza", accepted: true, active: true, missingConsents: [] }]);
      expect((await caller.patientArea.home()).state).toBe("ok");
      expect((await caller.patientArea.profile()).patientId).toBe(id);
      // Conta como um paciente ativo na faixa gratuita, e o painel continua funcionando.
      expect(await caller.patients.count()).toEqual({ total: 1, active: 1 });
      await expect(caller.settings.get()).resolves.toBeDefined();
    }));

  it("accept de convite revogado, expirado ou com termo antigo responde BAD_REQUEST", () =>
    withRollback(async (tx) => {
      const { nutri, patient, token } = await invite(tx);
      const user = await createUser(tx, { email: "marina@exemplo.test" });
      await expect(callerFor(tx, user).invites.accept({ token, termsVersion: "0.1", acceptTcle: false })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });

      await callerFor(tx, nutri).invites.revoke({ patientId: patient.id });
      expect((await callerFor(tx, null).invites.preview({ token })).state).toBe("revogado");
      await expect(callerFor(tx, user).invites.accept({ token, ...ACCEPT })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Este convite não está mais disponível.",
      });

      const fresh = await callerFor(tx, nutri).invites.create({ patientId: patient.id, channel: "link" });
      await tx
        .update(schema.invites)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(and(eq(schema.invites.token, fresh.token), eq(schema.invites.status, "pending")));
      expect((await callerFor(tx, null).invites.preview({ token: fresh.token })).state).toBe("expirado");
      await expect(callerFor(tx, user).invites.accept({ token: fresh.token, ...ACCEPT })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Este convite expirou. Peça um novo a quem acompanha você.",
      });
      await expect(callerFor(tx, null).invites.accept({ token: fresh.token, ...ACCEPT })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));
});
