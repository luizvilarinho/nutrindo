import { schema, type SubscriptionRow } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createFakeBilling } from "../test/fake-billing";
import { closeTestDb, createNutritionist, createSubscription, hasDb, withRollback } from "../test/harness";
import type { MpPreapproval } from "./gateway";
import { applyPreapproval, expireOverdueSubscriptions } from "./subscriptions";

const NOW = new Date("2026-12-11T12:00:00Z");
const DAY = 86_400_000;
const NEXT = new Date(NOW.getTime() + 12 * DAY);

function row(patch: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    nutritionistId: "00000000-0000-4000-8000-000000000002",
    planId: "essencial",
    scheduledPlanId: null,
    scheduledFrom: null,
    status: "active",
    mpPreapprovalId: "pre-1",
    initPoint: "https://mp.test/checkout?preapproval_id=pre-1",
    nextPaymentDate: NEXT,
    overdueSince: null,
    paidUntil: null,
    canceledAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...patch,
  };
}

function mp(patch: Partial<MpPreapproval> = {}): MpPreapproval {
  return {
    id: "pre-1",
    status: "authorized",
    externalReference: null,
    nextPaymentDate: NEXT,
    amount: 65,
    chargedQuantity: 1,
    lastChargedDate: null,
    ...patch,
  };
}

describe("applyPreapproval", () => {
  it("pendente com a primeira cobrança vira ativa e limpa o atraso", () => {
    expect(applyPreapproval(row({ status: "pending", overdueSince: NOW }), mp(), NOW)).toEqual({ status: "active", overdueSince: null, nextPaymentDate: NEXT });
  });

  it("pendente sem cobrança continua pendente", () => {
    expect(applyPreapproval(row({ status: "pending" }), mp({ chargedQuantity: 0 }), NOW)).toEqual({ nextPaymentDate: NEXT });
  });

  it("cancelada no Mercado Pago: ativa vale até a próxima cobrança; em atraso, até o fim do prazo; pendente, sem período", () => {
    expect(applyPreapproval(row(), mp({ status: "canceled" }), NOW)).toMatchObject({ status: "canceled", canceledAt: NOW, paidUntil: NEXT });
    const since = new Date(NOW.getTime() - 3 * DAY);
    expect(applyPreapproval(row({ overdueSince: since }), mp({ status: "canceled" }), NOW)).toMatchObject({
      paidUntil: new Date(since.getTime() + 15 * DAY),
    });
    expect(applyPreapproval(row({ status: "pending" }), mp({ status: "canceled" }), NOW)).toMatchObject({ status: "canceled", paidUntil: null });
    expect(applyPreapproval(row({ status: "canceled" }), mp({ status: "canceled" }), NOW)).toEqual({});
  });

  it("linha cancelada não reabre", () => {
    expect(applyPreapproval(row({ status: "canceled" }), mp(), NOW)).toEqual({});
  });

  it("aplica a descida agendada vencida", () => {
    const due = row({ planId: "profissional", scheduledPlanId: "essencial", scheduledFrom: new Date(NOW.getTime() - DAY) });
    expect(applyPreapproval(due, mp(), NOW)).toMatchObject({ planId: "essencial", scheduledPlanId: null, scheduledFrom: null });
    const future = row({ planId: "profissional", scheduledPlanId: "essencial", scheduledFrom: NEXT });
    expect(applyPreapproval(future, mp(), NOW)).toEqual({ nextPaymentDate: NEXT });
  });
});

describe.skipIf(!hasDb)("expireOverdueSubscriptions", () => {
  afterAll(closeTestDb);

  it("cancela só quem tem 15 dias de atraso ou mais; uma falha não para as outras", () =>
    withRollback(async (tx) => {
      const now = new Date();
      const days = (n: number) => new Date(now.getTime() - n * DAY);
      const fake = createFakeBilling();
      const late = await createSubscription(tx, (await createNutritionist(tx)).id, { overdueSince: days(16) });
      const recent = await createSubscription(tx, (await createNutritionist(tx)).id, { overdueSince: days(14) });
      const goneAtMp = await createSubscription(tx, (await createNutritionist(tx)).id, { overdueSince: days(20) });
      const failing = await createSubscription(tx, (await createNutritionist(tx)).id, { overdueSince: days(15) });
      fake.put(late.mpPreapprovalId);
      fake.put(recent.mpPreapprovalId);
      fake.put(failing.mpPreapprovalId);
      // `goneAtMp` não existe no Mercado Pago (404): conta como cancelada. `failing` falha com outro erro.
      const original = fake.gateway.cancelPreapproval;
      fake.gateway.cancelPreapproval = (id) => (id === failing.mpPreapprovalId ? Promise.reject(new Error("rede")) : original(id));

      expect(await expireOverdueSubscriptions(tx, fake.gateway, now)).toEqual({ canceled: 2, cleared: 0, failed: 1 });
      const status = async (id: string) => (await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.id, id)))[0];
      expect(await status(late.id)).toMatchObject({ status: "canceled", paidUntil: now, canceledAt: now });
      expect(fake.preapprovals.get(late.mpPreapprovalId)?.status).toBe("canceled");
      expect((await status(goneAtMp.id))?.status).toBe("canceled");
      expect((await status(recent.id))?.status).toBe("active");
      expect((await status(failing.id))?.status).toBe("active");
      expect(fake.calls).not.toContain(`cancel:${recent.mpPreapprovalId}`);
    }));

  it("antes de cancelar, confere no Mercado Pago: cobrança aprovada depois do atraso só limpa o atraso", () =>
    withRollback(async (tx) => {
      const now = new Date();
      const since = new Date(now.getTime() - 16 * DAY);
      const fake = createFakeBilling();
      const paid = await createSubscription(tx, (await createNutritionist(tx)).id, { overdueSince: since });
      const stillLate = await createSubscription(tx, (await createNutritionist(tx)).id, { overdueSince: since });
      const canceledAtMp = await createSubscription(tx, (await createNutritionist(tx)).id, { overdueSince: since });
      // A regularização foi aprovada (o webhook se perdeu).
      fake.put(paid.mpPreapprovalId, { lastChargedDate: new Date(now.getTime() - 2 * DAY) });
      // A última cobrança aprovada é de antes do atraso.
      fake.put(stillLate.mpPreapprovalId, { lastChargedDate: new Date(since.getTime() - 30 * DAY) });
      fake.put(canceledAtMp.mpPreapprovalId, { status: "canceled" });

      expect(await expireOverdueSubscriptions(tx, fake.gateway, now)).toEqual({ canceled: 2, cleared: 1, failed: 0 });
      const status = async (id: string) => (await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.id, id)))[0];
      expect(await status(paid.id)).toMatchObject({ status: "active", overdueSince: null });
      expect(fake.calls).not.toContain(`cancel:${paid.mpPreapprovalId}`);
      expect((await status(stillLate.id))?.status).toBe("canceled");
      expect(fake.calls).toContain(`cancel:${stillLate.mpPreapprovalId}`);
      expect((await status(canceledAtMp.id))?.status).toBe("canceled");
      expect(fake.calls).not.toContain(`cancel:${canceledAtMp.mpPreapprovalId}`);
    }));
});
