import { schema } from "@nutrindo/db";
import { TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { audit } from "./audit";
import { assertOwnPatient } from "./ownership";
import {
  closeTestDb,
  createNutritionist,
  createPatient,
  createProfile,
  createUser,
  hasDb,
  linkPatient,
  withRollback,
} from "./test/harness";
import {
  createCallerFactory,
  createTRPCRouter,
  INTERNAL_MESSAGE,
  nutritionistProcedure,
  patientProcedure,
  publicProcedure,
  type AuthUser,
} from "./trpc";
import type { Database } from "@nutrindo/db";

// Router só de teste, para exercitar as procedures base sem depender dos routers de tela.
const probeRouter = createTRPCRouter({
  nutritionist: nutritionistProcedure.query(({ ctx }) => ctx.nutritionistId),
  patient: patientProcedure.query(({ ctx }) => ctx.patientId),
});
const probe = (tx: Database, user: AuthUser | null) =>
  createCallerFactory(probeRouter)({ db: tx, user, appUrl: "http://127.0.0.1:3200", email: null, billing: null });

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (e) {
    return e instanceof TRPCError ? e.code : String(e);
  }
}

describe.skipIf(!hasDb)("procedures base", () => {
  afterAll(closeTestDb);

  it("anônimo recebe UNAUTHORIZED", () =>
    withRollback(async (tx) => {
      expect(await codeOf(probe(tx, null).nutritionist())).toBe("UNAUTHORIZED");
      expect(await codeOf(probe(tx, null).patient())).toBe("UNAUTHORIZED");
    }));

  it("nutricionista passa em nutritionistProcedure; paciente recebe FORBIDDEN", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      const patient = await createPatient(tx, nutri.id);
      await linkPatient(tx, patient, user);

      expect(await probe(tx, nutri).nutritionist()).toBe(nutri.id);
      expect(await codeOf(probe(tx, user).nutritionist())).toBe("FORBIDDEN");
      expect(await probe(tx, user).patient()).toBe(patient.id);
    }));

  it("nutricionista sem vínculo de paciente recebe FORBIDDEN em patientProcedure", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      expect(await codeOf(probe(tx, nutri).patient())).toBe("FORBIDDEN");
    }));

  it("paciente desativado ou sem TCLE (remoto) recebe FORBIDDEN", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);

      const inactiveUser = await createUser(tx);
      await createProfile(tx, inactiveUser, { defaultArea: "patient" });
      const inactive = await createPatient(tx, nutri.id, { active: false });
      await linkPatient(tx, inactive, inactiveUser);
      expect(await codeOf(probe(tx, inactiveUser).patient())).toBe("FORBIDDEN");

      const remoteUser = await createUser(tx);
      await createProfile(tx, remoteUser, { defaultArea: "patient" });
      const remote = await createPatient(tx, nutri.id, { remoteCare: true });
      await linkPatient(tx, remote, remoteUser, { consents: ["lgpd"] });
      expect(await codeOf(probe(tx, remoteUser).patient())).toBe("FORBIDDEN");
    }));

  it("usa o vínculo utilizável aceito mais recentemente", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      const older = await createPatient(tx, a.id);
      const newer = await createPatient(tx, b.id);
      await linkPatient(tx, older, user, { acceptedAt: new Date("2026-01-01T12:00:00Z") });
      await linkPatient(tx, newer, user, { acceptedAt: new Date("2026-06-01T12:00:00Z") });
      expect(await probe(tx, user).patient()).toBe(newer.id);
    }));

  it("assertOwnPatient de outra nutricionista responde NOT_FOUND", () =>
    withRollback(async (tx) => {
      const a = await createNutritionist(tx);
      const b = await createNutritionist(tx);
      const patient = await createPatient(tx, b.id);
      expect(await codeOf(assertOwnPatient(tx, a.id, patient.id))).toBe("NOT_FOUND");
      expect((await assertOwnPatient(tx, b.id, patient.id)).id).toBe(patient.id);
    }));

  it("audit grava na transação e some no rollback", async () => {
    const actorId = crypto.randomUUID();
    await withRollback(async (tx) => {
      await audit(tx, {
        actor: { userId: actorId, area: "nutritionist" },
        action: "patient.deactivated",
        resourceType: "patient",
        resourceId: "x",
        metadata: { count: 1 },
      });
      const rows = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorUserId, actorId));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.metadata).toEqual({ count: 1 });
    });
    const after = await withRollback((tx) =>
      tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.actorUserId, actorId)),
    );
    expect(after).toHaveLength(0);
  });
});

describe("formato do erro", () => {
  it("erro interno chega ao cliente sem a mensagem original (SQL e valores)", async () => {
    const router = createTRPCRouter({
      fail: publicProcedure.query(() => {
        throw new Error("Failed query: select * from anamneses params: segredo-clinico");
      }),
    });
    const res = await fetchRequestHandler({
      endpoint: "/trpc",
      req: new Request("http://127.0.0.1/trpc/fail"),
      router,
      createContext: () => ({ db: null as never, user: null, appUrl: "", email: null, billing: null }),
    });
    const body = (await res.json()) as { error: { json: { message: string } } };
    expect(res.status).toBe(500);
    expect(body.error.json.message).toBe(INTERNAL_MESSAGE);
  });
});
