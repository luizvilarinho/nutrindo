import { schema } from "@nutrindo/db";
import { afterAll, describe, expect, it } from "vitest";
import { closeTestDb, createNutritionist, hasDb, withRollback } from "../test/harness";
import { CARD_ATTEMPTS_MESSAGE, CARD_ATTEMPTS_PER_DAY, CARD_ATTEMPTS_PER_HOUR, registerCardAttempt } from "./card-attempts";

const HOUR = 60 * 60 * 1000;

describe.skipIf(!hasDb)("limite de tentativas de cartão", () => {
  afterAll(closeTestDb);

  it("aceita até o limite da hora e recusa a seguinte; cada nutricionista conta à parte", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const other = await createNutritionist(tx);
      const now = new Date();
      for (let i = 0; i < CARD_ATTEMPTS_PER_HOUR; i++) await registerCardAttempt(tx, nutri.id, "checkout", now);
      await expect(registerCardAttempt(tx, nutri.id, "upgrade", now)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: CARD_ATTEMPTS_MESSAGE,
      });
      await expect(registerCardAttempt(tx, other.id, "checkout", now)).resolves.toBeUndefined();
    }));

  it("tentativas de mais de 1 hora não contam para a hora, mas contam para o dia", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const now = new Date();
      const old = (n: number) =>
        Array.from({ length: n }, () => ({
          actorUserId: nutri.id,
          actorArea: "nutritionist" as const,
          action: "billing.card_attempt",
          resourceType: "nutritionist",
          resourceId: nutri.id,
          metadata: { kind: "checkout" },
          createdAt: new Date(now.getTime() - 2 * HOUR),
        }));
      await tx.insert(schema.auditEvents).values(old(CARD_ATTEMPTS_PER_DAY - 1));
      await expect(registerCardAttempt(tx, nutri.id, "checkout", now)).resolves.toBeUndefined();
      await expect(registerCardAttempt(tx, nutri.id, "checkout", now)).rejects.toMatchObject({ message: CARD_ATTEMPTS_MESSAGE });
    }));
});
