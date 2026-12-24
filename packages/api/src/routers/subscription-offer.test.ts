import type { Database } from "@nutrindo/db";
import { afterAll, describe, expect, it } from "vitest";
import { createFakeBilling } from "../test/fake-billing";
import { callerFor, closeTestDb, createNutritionist, createSubscription, hasDb, withRollback } from "../test/harness";

// Regra de oferta real, sem simular `isOfferedPlan`. Faixa fora de oferta (Profissional): o servidor recusa mesmo
// quem chama a API sem passar pela tela, mas quem já está nela regulariza, desce e cancela.

const REFUSED = { code: "BAD_REQUEST", message: "Esta faixa não está disponível." };
const DAY = 86_400_000;

/** Nutricionista que já assina a Profissional (no banco e no Mercado Pago falso). */
async function profissionalNutri(tx: Database, opts: Parameters<typeof createSubscription>[2] = {}) {
  const nutri = await createNutritionist(tx);
  const fake = createFakeBilling();
  const row = await createSubscription(tx, nutri.id, { planId: "profissional", ...opts });
  fake.put(row.mpPreapprovalId, { nextPaymentDate: row.nextPaymentDate, amount: 150 });
  return { fake, row, caller: callerFor(tx, nutri, { billing: fake.gateway }) };
}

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

  it("a Essencial, à venda, é contratada por R$ 65 e vale depois da primeira cobrança", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      expect(await caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" })).toEqual({ ok: true });
      expect(fake.calls).toEqual(["create:pre-1:65"]);
      Object.assign(fake.preapprovals.get("pre-1")!, { chargedQuantity: 1, nextPaymentDate: new Date(Date.now() + 30 * DAY) });
      expect(await caller.subscription.get()).toMatchObject({ planId: "essencial", status: "active", pending: null });
    }));

  it("quem já está na Profissional agenda a descida para a Essencial", () =>
    withRollback(async (tx) => {
      const { fake, row, caller } = await profissionalNutri(tx);
      expect(await caller.subscription.scheduleDowngrade({ planId: "essencial" })).toMatchObject({
        planId: "profissional",
        status: "active",
        scheduledPlanId: "essencial",
      });
      expect(fake.calls).toContain(`update:${row.mpPreapprovalId}:65`);
    }));

  it("quem está em atraso na Profissional regulariza com outro cartão e continua nela", () =>
    withRollback(async (tx) => {
      const { fake, row, caller } = await profissionalNutri(tx, { overdueSince: new Date(Date.now() - 2 * DAY) });
      expect(await caller.subscription.regularize({ cardToken: "tok-1" })).toEqual({ ok: true });
      expect(fake.calls).toEqual([`card:${row.mpPreapprovalId}`]);
      expect(await caller.subscription.get()).toMatchObject({ planId: "profissional", status: "active" });
    }));

  it("quem cancela a Profissional fica nela até o fim do período pago e só assina de novo uma faixa à venda", () =>
    withRollback(async (tx) => {
      const { fake, row, caller } = await profissionalNutri(tx);
      expect(await caller.subscription.cancel()).toMatchObject({ planId: "profissional", status: "canceled" });
      expect(fake.calls).toContain(`cancel:${row.mpPreapprovalId}`);

      await expect(caller.subscription.startCheckout({ planId: "profissional", cardToken: "tok-1" })).rejects.toMatchObject(REFUSED);
      await caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" });
      // Até a primeira cobrança ser aprovada, vale o período já pago.
      expect(await caller.subscription.get()).toMatchObject({
        planId: "profissional",
        status: "canceled",
        pending: { planId: "essencial", state: "processando" },
      });
      Object.assign(fake.preapprovals.get("pre-1")!, { chargedQuantity: 1, nextPaymentDate: new Date(Date.now() + 30 * DAY) });
      expect(await caller.subscription.get()).toMatchObject({ planId: "essencial", status: "active", pending: null });
    }));
});
