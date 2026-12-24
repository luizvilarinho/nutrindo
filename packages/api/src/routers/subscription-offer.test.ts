import { afterAll, describe, expect, it } from "vitest";
import { createFakeBilling } from "../test/fake-billing";
import { callerFor, closeTestDb, createNutritionist, createSubscription, hasDb, withRollback } from "../test/harness";

// Faixa fora de oferta (Profissional): o servidor recusa mesmo quem chama a API sem passar pela tela.

const REFUSED = { code: "BAD_REQUEST", message: "Esta faixa não está disponível." };

describe.skipIf(!hasDb)("faixa fora de oferta", () => {
  afterAll(closeTestDb);

  it("não dá para contratar", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      await expect(caller.subscription.startCheckout({ planId: "profissional", cardToken: "tok-1" })).rejects.toMatchObject(REFUSED);
      expect(fake.calls).toEqual([]);
    }));

  it("não dá para subir nem agendar a partir da Essencial", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const row = await createSubscription(tx, nutri.id);
      fake.put(row.mpPreapprovalId, { nextPaymentDate: row.nextPaymentDate });
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      await expect(caller.subscription.upgradeQuote({ planId: "profissional" })).rejects.toMatchObject(REFUSED);
      await expect(caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } })).rejects.toMatchObject(REFUSED);
      await expect(caller.subscription.scheduleDowngrade({ planId: "profissional" })).rejects.toMatchObject(REFUSED);
      expect(fake.calls).toEqual([]);
    }));
});
