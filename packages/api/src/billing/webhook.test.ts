import { createHmac, randomUUID } from "node:crypto";
import { schema, type Database } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createFakeBilling } from "../test/fake-billing";
import type { ConversionTracker } from "../conversion";
import { closeTestDb, createNutritionist, createSubscription, hasDb, recordConversions, withRollback } from "../test/harness";
import { handleMercadoPagoWebhook, verifyMercadoPagoSignature } from "./webhook";

const SECRET = "segredo-teste";
const TS = "1765450000";
const REQUEST_ID = "req-1";

function signature(dataId: string, opts: { secret?: string; requestId?: string } = {}): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:${opts.requestId ?? REQUEST_ID};ts:${TS};`;
  return `ts=${TS},v1=${createHmac("sha256", opts.secret ?? SECRET).update(manifest).digest("hex")}`;
}

describe("x-signature do Mercado Pago", () => {
  const base = { xRequestId: REQUEST_ID, dataId: "pre-abc", secret: SECRET };

  it("aceita a assinatura certa, com espaços e o id em maiúsculas", () => {
    expect(verifyMercadoPagoSignature({ ...base, xSignature: signature("pre-abc") })).toBe(true);
    expect(verifyMercadoPagoSignature({ ...base, xSignature: signature("pre-abc").replace(",", " , ") })).toBe(true);
    expect(verifyMercadoPagoSignature({ ...base, dataId: "PRE-ABC", xSignature: signature("pre-abc") })).toBe(true);
  });

  it("recusa v1 alterado, ts ausente, outro segredo e header malformado", () => {
    const good = signature("pre-abc");
    expect(verifyMercadoPagoSignature({ ...base, xSignature: good.slice(0, -1) + (good.endsWith("0") ? "1" : "0") })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, xSignature: good.replace(`ts=${TS},`, "") })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, xSignature: signature("pre-abc", { secret: "outro" }) })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, xSignature: "lixo" })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, xSignature: null })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, xRequestId: "req-2", xSignature: good })).toBe(false);
  });
});

describe.skipIf(!hasDb)("webhook do Mercado Pago", () => {
  afterAll(closeTestDb);

  function deliver(
    db: Database,
    fake: ReturnType<typeof createFakeBilling> | null,
    dataId: string,
    type: string,
    opts: { secret?: string; xSignature?: string; conversions?: ConversionTracker } = {},
  ) {
    return handleMercadoPagoWebhook({
      db,
      gateway: fake?.gateway ?? null,
      secret: "secret" in opts ? opts.secret : SECRET,
      xSignature: opts.xSignature ?? signature(dataId),
      xRequestId: REQUEST_ID,
      dataId,
      type,
      now: new Date(),
      conversions: opts.conversions,
    });
  }

  async function rowOf(tx: Database, id: string) {
    const [row] = await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.id, id));
    return row!;
  }

  it("sem segredo ou sem gateway responde 503 e não muda nada", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id, { status: "pending" });
      const fake = createFakeBilling();
      fake.put(row.mpPreapprovalId);
      expect(await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval", { secret: undefined })).toEqual({ status: 503, result: "unconfigured" });
      expect(await deliver(tx, null, row.mpPreapprovalId, "subscription_preapproval")).toEqual({ status: 503, result: "unconfigured" });
      expect((await rowOf(tx, row.id)).status).toBe("pending");
      expect(fake.calls).toEqual([]);
    }));

  it("assinatura inválida responde 401 sem consultar o Mercado Pago", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id, { status: "pending" });
      const fake = createFakeBilling();
      fake.put(row.mpPreapprovalId);
      const res = await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval", { xSignature: signature("outro-id") });
      expect(res).toEqual({ status: 401, result: "invalid-signature" });
      expect((await rowOf(tx, row.id)).status).toBe("pending");
      expect(fake.calls).toEqual([]);
    }));

  it("assinatura autorizada e cobrada ativa a contratação; repetir o evento dá o mesmo estado", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id, { status: "pending", nextPaymentDate: null });
      const fake = createFakeBilling();
      const next = new Date(Date.now() + 30 * 86_400_000);
      fake.put(row.mpPreapprovalId, { status: "authorized", chargedQuantity: 1, nextPaymentDate: next });
      expect(await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval")).toEqual({ status: 200, result: "updated" });
      const first = await rowOf(tx, row.id);
      expect(first).toMatchObject({ status: "active", overdueSince: null, nextPaymentDate: next });
      expect(await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval")).toEqual({ status: 200, result: "unchanged" });
      expect(await rowOf(tx, row.id)).toMatchObject({ status: "active", nextPaymentDate: next, planId: first.planId });
    }));

  it("assinatura autorizada sem cobrança continua pendente", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id, { status: "pending" });
      const fake = createFakeBilling();
      fake.put(row.mpPreapprovalId, { status: "authorized", chargedQuantity: 0 });
      await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval");
      expect((await rowOf(tx, row.id)).status).toBe("pending");
    }));

  it("fatura recusada marca o atraso (a segunda mantém a data); aprovada limpa", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id);
      const fake = createFakeBilling();
      fake.put(row.mpPreapprovalId);
      fake.invoices.set("inv-1", { id: "inv-1", preapprovalId: row.mpPreapprovalId, paymentStatus: "rejected", debitDate: new Date() });
      await deliver(tx, fake, "inv-1", "subscription_authorized_payment");
      const since = (await rowOf(tx, row.id)).overdueSince;
      expect(since).toBeInstanceOf(Date);

      fake.invoices.set("inv-2", { id: "inv-2", preapprovalId: row.mpPreapprovalId, paymentStatus: "rejected", debitDate: new Date() });
      await deliver(tx, fake, "inv-2", "subscription_authorized_payment");
      expect((await rowOf(tx, row.id)).overdueSince).toEqual(since);

      fake.invoices.set("inv-3", { id: "inv-3", preapprovalId: row.mpPreapprovalId, paymentStatus: "approved", debitDate: new Date() });
      await deliver(tx, fake, "inv-3", "subscription_authorized_payment");
      expect(await rowOf(tx, row.id)).toMatchObject({ status: "active", overdueSince: null });
    }));

  it("recusa velha (de um ciclo já pago depois) não marca atraso", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id);
      const fake = createFakeBilling();
      const monthAgo = new Date(Date.now() - 30 * 86_400_000);
      fake.put(row.mpPreapprovalId, { lastChargedDate: new Date(Date.now() - 2 * 86_400_000) });
      fake.invoices.set("inv-old", { id: "inv-old", preapprovalId: row.mpPreapprovalId, paymentStatus: "rejected", debitDate: monthAgo });
      expect(await deliver(tx, fake, "inv-old", "subscription_authorized_payment")).toMatchObject({ status: 200 });
      expect((await rowOf(tx, row.id)).overdueSince).toBeNull();
    }));

  it("fora de ordem: a fatura aprovada antes do evento da assinatura termina ativa", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id, { status: "pending" });
      const fake = createFakeBilling();
      // O resumo da assinatura ainda não contou a cobrança.
      fake.put(row.mpPreapprovalId, { status: "authorized", chargedQuantity: 0 });
      fake.invoices.set("inv-1", { id: "inv-1", preapprovalId: row.mpPreapprovalId, paymentStatus: "approved", debitDate: new Date() });
      expect(await deliver(tx, fake, "inv-1", "subscription_authorized_payment")).toMatchObject({ status: 200 });
      expect((await rowOf(tx, row.id)).status).toBe("active");
      await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval");
      expect((await rowOf(tx, row.id)).status).toBe("active");
    }));

  it("cancelada no Mercado Pago: a linha ativa vale até a próxima cobrança", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id);
      const fake = createFakeBilling();
      fake.put(row.mpPreapprovalId, { status: "canceled" });
      await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval");
      expect(await rowOf(tx, row.id)).toMatchObject({ status: "canceled", paidUntil: row.nextPaymentDate });
    }));

  it("tópico order: order aprovada da diferença libera a subida; repetir não muda nada; o tópico payment é ignorado", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const row = await createSubscription(tx, nutri.id);
      const fake = createFakeBilling();
      fake.put(row.mpPreapprovalId, { nextPaymentDate: row.nextPaymentDate });
      const changeId = randomUUID();
      await tx.insert(schema.planChanges).values({
        id: changeId,
        nutritionistId: nutri.id,
        subscriptionId: row.id,
        fromPlanId: "essencial",
        toPlanId: "profissional",
        amountCents: 2000,
        cycleEnd: row.nextPaymentDate!,
        status: "pending",
        expiresAt: new Date(Date.now() + 3_600_000),
      });
      // O id das orders é alfanumérico em maiúsculas (ORD01...): a assinatura usa ele em minúsculas.
      const order = fake.pay(changeId, { amount: 20, id: "ORD01TESTE" });
      expect(await deliver(tx, fake, order.id, "order", { xSignature: signature("outro") })).toEqual({ status: 401, result: "invalid-signature" });
      expect((await rowOf(tx, row.id)).planId).toBe("essencial");
      expect(await deliver(tx, fake, "123456", "payment")).toEqual({ status: 200, result: "ignored" });
      expect((await rowOf(tx, row.id)).planId).toBe("essencial");
      expect(await deliver(tx, fake, order.id, "order")).toEqual({ status: 200, result: "updated" });
      expect((await rowOf(tx, row.id)).planId).toBe("profissional");
      expect(await deliver(tx, fake, order.id, "order")).toEqual({ status: 200, result: "unchanged" });
      expect(await deliver(tx, fake, "123456", "payment")).toEqual({ status: 200, result: "ignored" });
    }));

  describe("eventos de conversão", () => {
    it("assinatura_paga sai uma vez na 1ª ativação, pela fatura ou pela assinatura, com a origem; repetido e renovação não", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        await tx.update(schema.nutritionists).set({ utmSource: "instagram" }).where(eq(schema.nutritionists.userId, nutri.id));
        const row = await createSubscription(tx, nutri.id, { status: "pending", planId: "profissional" });
        const fake = createFakeBilling();
        fake.put(row.mpPreapprovalId, { status: "authorized", chargedQuantity: 0 });
        fake.invoices.set("inv-1", { id: "inv-1", preapprovalId: row.mpPreapprovalId, paymentStatus: "approved", debitDate: new Date() });
        const { events, track } = recordConversions();
        // Fora de ordem: a fatura aprovada chega antes; depois a assinatura e as duas de novo.
        await deliver(tx, fake, "inv-1", "subscription_authorized_payment", { conversions: track });
        fake.put(row.mpPreapprovalId, { status: "authorized", chargedQuantity: 1 });
        await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval", { conversions: track });
        await deliver(tx, fake, "inv-1", "subscription_authorized_payment", { conversions: track });
        await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval", { conversions: track });
        // Renovação: outra fatura aprovada da assinatura já ativa.
        fake.invoices.set("inv-2", { id: "inv-2", preapprovalId: row.mpPreapprovalId, paymentStatus: "approved", debitDate: new Date() });
        await deliver(tx, fake, "inv-2", "subscription_authorized_payment", { conversions: track });
        expect((await rowOf(tx, row.id)).status).toBe("active");
        expect(events).toEqual([{ name: "assinatura_paga", props: { faixa: "profissional", origem: "instagram" } }]);
      }));

    it("faixa_alterada sai uma vez quando a order da subida é aplicada e quando a troca agendada passa a valer", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        const row = await createSubscription(tx, nutri.id);
        const fake = createFakeBilling();
        fake.put(row.mpPreapprovalId, { nextPaymentDate: row.nextPaymentDate });
        const changeId = randomUUID();
        await tx.insert(schema.planChanges).values({
          id: changeId,
          nutritionistId: nutri.id,
          subscriptionId: row.id,
          fromPlanId: "essencial",
          toPlanId: "profissional",
          amountCents: 2000,
          cycleEnd: row.nextPaymentDate!,
          status: "pending",
          expiresAt: new Date(Date.now() + 3_600_000),
        });
        const order = fake.pay(changeId, { amount: 20 });
        const { events, track } = recordConversions();
        await deliver(tx, fake, order.id, "order", { conversions: track });
        await deliver(tx, fake, order.id, "order", { conversions: track });
        expect(events).toEqual([{ name: "faixa_alterada", props: { faixa: "profissional" } }]);

        // Descida agendada que já venceu: aplicada na reconciliação da assinatura, uma vez.
        await tx
          .update(schema.subscriptions)
          .set({ scheduledPlanId: "essencial", scheduledFrom: new Date(Date.now() - 60_000) })
          .where(eq(schema.subscriptions.id, row.id));
        await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval", { conversions: track });
        await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval", { conversions: track });
        expect(events).toEqual([
          { name: "faixa_alterada", props: { faixa: "profissional" } },
          { name: "faixa_alterada", props: { faixa: "essencial" } },
        ]);
      }));

    it("falha no envio do evento não quebra o webhook", () =>
      withRollback(async (tx) => {
        const nutri = await createNutritionist(tx);
        const row = await createSubscription(tx, nutri.id, { status: "pending" });
        const fake = createFakeBilling();
        fake.put(row.mpPreapprovalId, { status: "authorized", chargedQuantity: 1 });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const res = await deliver(tx, fake, row.mpPreapprovalId, "subscription_preapproval", {
          conversions: async () => {
            throw new Error("vercel fora do ar");
          },
        });
        expect(res).toEqual({ status: 200, result: "updated" });
        expect((await rowOf(tx, row.id)).status).toBe("active");
        warn.mockRestore();
      }));
  });

  it("id desconhecido e tipo desconhecido respondem 200 sem mudar nada", () =>
    withRollback(async (tx) => {
      const fake = createFakeBilling();
      expect(await deliver(tx, fake, "pre-nao-existe", "subscription_preapproval")).toEqual({ status: 200, result: "unknown" });
      fake.put("pre-de-outra-integracao");
      expect(await deliver(tx, fake, "pre-de-outra-integracao", "subscription_preapproval")).toEqual({ status: 200, result: "unknown" });
      expect(await deliver(tx, fake, "123", "merchant_order")).toEqual({ status: 200, result: "ignored" });
      // Order que não é de uma troca do Nutrindo.
      fake.orders.set("ord-x", { id: "ord-x", status: "processed", statusDetail: "accredited", method: "visa", externalReference: null, amount: 65, currency: "BRL", dateApproved: new Date() });
      expect(await deliver(tx, fake, "ord-x", "order")).toEqual({ status: 200, result: "unknown" });
      expect(await deliver(tx, fake, "ord-nao-existe", "order")).toEqual({ status: 200, result: "unknown" });
    }));

  it("assinatura autorizada ou order aprovada com referência do Nutrindo, mas sem registro no banco, vai para o log", () =>
    withRollback(async (tx) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const fake = createFakeBilling();
        const ref = randomUUID();
        fake.put("pre-orfa", { externalReference: ref });
        expect(await deliver(tx, fake, "pre-orfa", "subscription_preapproval")).toEqual({ status: 200, result: "unknown" });
        const order = fake.pay(randomUUID(), { amount: 85 });
        expect(await deliver(tx, fake, order.id, "order")).toEqual({ status: 200, result: "unknown" });
        expect(warn.mock.calls.map(([line]) => String(line))).toEqual([
          expect.stringContaining(`Assinatura pre-orfa autorizada no Mercado Pago (referência ${ref}) sem registro no Nutrindo`),
          expect.stringContaining(`Order ${order.id} aprovada no Mercado Pago`),
        ]);
        // Cancelada, ou order ainda não aprovada: nada no log.
        warn.mockClear();
        fake.put("pre-cancelada", { externalReference: randomUUID(), status: "canceled" });
        expect(await deliver(tx, fake, "pre-cancelada", "subscription_preapproval")).toEqual({ status: 200, result: "unknown" });
        const waiting = fake.pay(randomUUID(), { amount: 85, status: "action_required", dateApproved: null });
        expect(await deliver(tx, fake, waiting.id, "order")).toEqual({ status: 200, result: "unknown" });
        expect(warn).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    }));
});
