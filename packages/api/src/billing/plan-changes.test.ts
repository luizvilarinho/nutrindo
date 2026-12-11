import { randomUUID } from "node:crypto";
import { schema, type Database, type NewPlanChangeRow } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createFakeBilling } from "../test/fake-billing";
import { closeTestDb, createNutritionist, createSubscription, hasDb, withRollback } from "../test/harness";
import type { MpOrder } from "./gateway";
import { reconcileChange, reconcileOrder, releasePendingPix } from "./plan-changes";

const DAY = 86_400_000;

/** Essencial ativa com uma subida para a Profissional aguardando R$ 33,40, no banco e no Mercado Pago falso. */
async function setup(tx: Database, patch: Partial<NewPlanChangeRow> = {}) {
  const nutri = await createNutritionist(tx);
  const sub = await createSubscription(tx, nutri.id);
  const fake = createFakeBilling();
  fake.put(sub.mpPreapprovalId, { nextPaymentDate: sub.nextPaymentDate });
  const [change] = await tx
    .insert(schema.planChanges)
    .values({
      id: randomUUID(),
      nutritionistId: nutri.id,
      subscriptionId: sub.id,
      fromPlanId: "essencial",
      toPlanId: "profissional",
      amountCents: 3340,
      cycleEnd: sub.nextPaymentDate!,
      status: "pending",
      expiresAt: new Date(Date.now() + 60 * 60_000),
      ...patch,
    })
    .returning();
  const pay = (p: Partial<MpOrder> = {}) => fake.pay(change!.id, { amount: 33.4, ...p });
  const state = async () => ({
    sub: (await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.id, sub.id)))[0]!,
    change: (await tx.select().from(schema.planChanges).where(eq(schema.planChanges.id, change!.id)))[0]!,
  });
  return { fake, sub, change: change!, pay, state };
}

describe.skipIf(!hasDb)("liberação da subida pela order da diferença", () => {
  afterAll(closeTestDb);

  it("aprovado e conferido: faixa maior na hora e valor mensal novo no Mercado Pago", () =>
    withRollback(async (tx) => {
      const { fake, sub, pay, state } = await setup(tx);
      const order = pay();
      expect(await reconcileOrder(tx, fake.gateway, order.id, new Date())).toBe("updated");
      const { sub: row, change } = await state();
      expect(row).toMatchObject({ planId: "profissional", scheduledPlanId: null });
      expect(change).toMatchObject({ status: "applied", mpOrderId: order.id });
      expect(change.appliedAt).toBeInstanceOf(Date);
      expect(fake.calls).toContain(`update:${sub.mpPreapprovalId}:150`);
    }));

  it("a mesma order de novo não muda nada; uma segunda order da troca não libera de novo", () =>
    withRollback(async (tx) => {
      const { fake, pay, state } = await setup(tx);
      const first = pay();
      await reconcileOrder(tx, fake.gateway, first.id, new Date());
      const updates = fake.calls.filter((c) => c.startsWith("update:")).length;
      expect(await reconcileOrder(tx, fake.gateway, first.id, new Date())).toBe("unchanged");
      const second = pay();
      expect(await reconcileOrder(tx, fake.gateway, second.id, new Date())).toBe("refused");
      expect(fake.calls.filter((c) => c.startsWith("update:")).length).toBe(updates);
      expect((await state()).change).toMatchObject({ status: "applied", mpOrderId: first.id });
    }));

  it("recusado ou em análise não libera e a troca continua aberta", () =>
    withRollback(async (tx) => {
      const { fake, pay, state } = await setup(tx);
      expect(await reconcileOrder(tx, fake.gateway, pay({ status: "failed", dateApproved: null }).id, new Date())).toBe("unchanged");
      expect(await reconcileOrder(tx, fake.gateway, pay({ status: "processing", dateApproved: null }).id, new Date())).toBe("unchanged");
      const { sub, change } = await state();
      expect(sub.planId).toBe("essencial");
      expect(change).toMatchObject({ status: "pending", mpOrderId: null });
    }));

  it("valor ou moeda divergente não libera: a troca é encerrada e a order fica registrada para estorno", () =>
    withRollback(async (tx) => {
      const wrong = await setup(tx);
      const order = wrong.pay({ amount: 1 });
      expect(await reconcileOrder(tx, wrong.fake.gateway, order.id, new Date())).toBe("refused");
      expect((await wrong.state()).sub.planId).toBe("essencial");
      expect((await wrong.state()).change).toMatchObject({ status: "canceled", mpOrderId: order.id });
      expect(wrong.fake.calls.some((c) => c.startsWith("update:"))).toBe(false);

      const currency = await setup(tx);
      expect(await reconcileOrder(tx, currency.fake.gateway, currency.pay({ currency: "USD" }).id, new Date())).toBe("refused");
      expect((await currency.state()).sub.planId).toBe("essencial");
    }));

  it("troca expirada ou substituída não libera", () =>
    withRollback(async (tx) => {
      const expired = await setup(tx, { expiresAt: new Date(Date.now() - 60_000) });
      expect(await reconcileOrder(tx, expired.fake.gateway, expired.pay().id, new Date())).toBe("refused");
      expect((await expired.state()).sub.planId).toBe("essencial");

      const replaced = await setup(tx, { status: "canceled" });
      expect(await reconcileOrder(tx, replaced.fake.gateway, replaced.pay().id, new Date())).toBe("refused");
      expect((await replaced.state()).sub.planId).toBe("essencial");
    }));

  it("assinatura renovada depois da troca (outro ciclo) ou cancelada não libera", () =>
    withRollback(async (tx) => {
      const renewed = await setup(tx);
      renewed.fake.preapprovals.get(renewed.sub.mpPreapprovalId)!.nextPaymentDate = new Date(renewed.sub.nextPaymentDate!.getTime() + 30 * DAY);
      expect(await reconcileOrder(tx, renewed.fake.gateway, renewed.pay().id, new Date())).toBe("refused");
      expect((await renewed.state()).sub.planId).toBe("essencial");

      const canceled = await setup(tx);
      await tx.update(schema.subscriptions).set({ status: "canceled", paidUntil: new Date(Date.now() + DAY) }).where(eq(schema.subscriptions.id, canceled.sub.id));
      expect(await reconcileOrder(tx, canceled.fake.gateway, canceled.pay().id, new Date())).toBe("refused");
      expect((await canceled.state()).sub.planId).toBe("essencial");
    }));

  it("leitura da tela: consulta a order gravada na troca e aplica só se aprovada", () =>
    withRollback(async (tx) => {
      const { fake, change, state } = await setup(tx);
      await reconcileChange(tx, fake.gateway, change, new Date());
      expect(fake.calls.some((c) => c.startsWith("order:"))).toBe(false);

      const order = fake.pay(change.id, { amount: 33.4, status: "processing", dateApproved: null });
      await tx.update(schema.planChanges).set({ mpOrderId: order.id }).where(eq(schema.planChanges.id, change.id));
      await reconcileChange(tx, fake.gateway, (await state()).change, new Date());
      expect((await state()).change.status).toBe("pending");

      Object.assign(order, { status: "processed", dateApproved: new Date() });
      await reconcileChange(tx, fake.gateway, (await state()).change, new Date());
      expect((await state()).sub.planId).toBe("profissional");
      expect((await state()).change).toMatchObject({ status: "applied", mpOrderId: order.id });
    }));

  it("liberar a troca: Pix aguardando é cancelado; order sem resultado ou aprovada e ainda não aplicada a deixa ocupada", () =>
    withRollback(async (tx) => {
      const { fake, change, pay } = await setup(tx);
      expect(await releasePendingPix(fake.gateway, change)).toBe("free");
      const cases: [Partial<MpOrder>, "free" | "busy"][] = [
        [{ method: "pix", status: "action_required", dateApproved: null }, "free"],
        [{ status: "processing", dateApproved: null }, "busy"],
        [{ status: "processed" }, "busy"],
        [{ status: "failed", dateApproved: null }, "free"],
      ];
      for (const [patch, expected] of cases) {
        const order = pay(patch);
        expect(await releasePendingPix(fake.gateway, { ...change, mpOrderId: order.id })).toBe(expected);
      }
      expect(fake.calls.filter((c) => c.startsWith("cancelorder:"))).toHaveLength(1);
    }));
});
