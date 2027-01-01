import { randomUUID } from "node:crypto";
import { schema, type Database } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { EmailSender } from "../email";
import type { AuthUser } from "../trpc";
import { callerFor, closeTestDb, createCarePackage, createNutritionist, createPatient, hasDb, withRollback } from "../test/harness";
import { PIX_EMAIL_SUBJECT } from "./pix";

const { auditEvents, careCharges, pixSettings } = schema;

const PIX = { keyType: "email" as const, key: "Recebe@Exemplo.test", holderName: "Ana Ribeiro", city: "São Paulo" };
const OTHER = { ...PIX, keyType: "telefone" as const, key: "(11) 98765-4321" };

function recordEmails() {
  const sent: Parameters<EmailSender["send"]>[0][] = [];
  return { sent, email: { send: async (msg) => void sent.push(msg) } satisfies EmailSender };
}

async function createCharge(tx: Database, nutritionist: AuthUser, values: Partial<typeof careCharges.$inferInsert> = {}) {
  const pkg = await createCarePackage(tx, await createPatient(tx, nutritionist.id));
  const id = randomUUID();
  await tx.insert(careCharges).values({ id, packageId: pkg.id, token: `t-${id}`, txid: "NT0", amountCents: 100, ...values });
  return id;
}

const isRevoked = async (tx: Database, id: string) => (await tx.select().from(careCharges).where(eq(careCharges.id, id)))[0]!.revokedAt !== null;
const auditOf = (tx: Database, user: AuthUser) => tx.select().from(auditEvents).where(eq(auditEvents.actorUserId, user.id)).orderBy(auditEvents.id);

describe.skipIf(!hasDb)("pix", () => {
  afterAll(closeTestDb);

  it("sem entrada recente responde PRECONDITION_FAILED e não grava", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const { sent, email } = recordEmails();
      for (const sessionSignedInAt of [new Date(Date.now() - 20 * 60_000), null]) {
        const caller = callerFor(tx, { ...nutri, sessionSignedInAt }, { email });
        await expect(caller.pix.save(PIX)).rejects.toMatchObject({ code: "PRECONDITION_FAILED", message: "Para mudar os dados para receber, entre de novo." });
        await expect(caller.pix.remove()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        expect(await caller.pix.get()).toEqual({ pix: null, openCharges: 0, recentSignIn: false });
      }
      expect(sent).toEqual([]);
      expect(await auditOf(tx, nutri)).toEqual([]);
    }));

  it("cadastro, troca e remoção avisam por e-mail sem a chave", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const { sent, email } = recordEmails();
      const caller = callerFor(tx, nutri, { email });

      expect(await caller.pix.save(PIX)).toEqual({ revokedCharges: 0, emailSent: true });
      expect(await caller.pix.get()).toEqual({ pix: { ...PIX, key: "recebe@exemplo.test" }, openCharges: 0, recentSignIn: true });
      expect(await caller.pix.save(OTHER)).toMatchObject({ emailSent: true });
      expect((await caller.pix.get()).pix?.key).toBe("+5511987654321");
      expect(await caller.pix.remove()).toMatchObject({ emailSent: true });
      expect((await caller.pix.get()).pix).toBeNull();
      expect(await caller.pix.remove()).toEqual({ revokedCharges: 0, emailSent: false });

      expect(sent.map((m) => [m.to, m.subject])).toEqual(Array(3).fill([nutri.email, PIX_EMAIL_SUBJECT]));
      expect(sent.map((m) => /foi (\w+) no Nutrindo/.exec(m.text)?.[1])).toEqual(["cadastrada", "trocada", "removida"]);
      expect(JSON.stringify(sent)).not.toMatch(/recebe@|987654321/i);

      const events = await auditOf(tx, nutri);
      expect(events.map((e) => [e.action, e.metadata])).toEqual([
        ["pix.saved", { keyType: "email", keyChanged: true, revokedCharges: 0 }],
        ["pix.saved", { keyType: "phone", keyChanged: true, revokedCharges: 0 }],
        ["pix.removed", { revokedCharges: 0 }],
      ]);
      expect(JSON.stringify(events)).not.toMatch(/recebe@|987654321|Ana Ribeiro|São Paulo/i);
    }));

  it("falha no e-mail mantém a troca", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const email: EmailSender = { send: () => Promise.reject(new Error("smtp fora do ar")) };
      expect(await callerFor(tx, nutri, { email }).pix.save(PIX)).toEqual({ revokedCharges: 0, emailSent: false });
      expect(await tx.select().from(pixSettings).where(eq(pixSettings.nutritionistId, nutri.id))).toHaveLength(1);
    }));

  it("trocar a chave revoga só as cobranças abertas da própria nutricionista; mudar a cidade não", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const { sent, email } = recordEmails();
      const caller = callerFor(tx, a, { email });
      await caller.pix.save(PIX);
      const mine = [await createCharge(tx, a), await createCharge(tx, a)];
      await createCharge(tx, a, { revokedAt: new Date() });
      const other = await createCharge(tx, b);
      expect((await caller.pix.get()).openCharges).toBe(2);

      expect(await caller.pix.save({ ...PIX, city: "Santos" })).toEqual({ revokedCharges: 0, emailSent: false });
      expect((await caller.pix.get()).openCharges).toBe(2);
      expect(sent).toHaveLength(1);

      expect(await caller.pix.save({ ...OTHER, city: "Santos" })).toEqual({ revokedCharges: 2, emailSent: true });
      for (const id of mine) expect(await isRevoked(tx, id)).toBe(true);
      expect(await isRevoked(tx, other)).toBe(false);
      expect((await caller.pix.get()).openCharges).toBe(0);

      await createCharge(tx, a);
      expect(await caller.pix.remove()).toEqual({ revokedCharges: 1, emailSent: true });
      expect(await isRevoked(tx, other)).toBe(false);
    }));

  it("recusa chave inválida", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      await expect(callerFor(tx, nutri).pix.save({ ...PIX, keyType: "cpf", key: "111.111.111-11" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }));
});
