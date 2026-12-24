import { APP_TIME_ZONE, prorateUpgrade, toISODateIn } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { CARD_NOT_ACCEPTED } from "../billing/decline";
import type { BillingGateway, CardInput } from "../billing/gateway";
import { createCaller } from "../root";
import { createFakeBilling } from "../test/fake-billing";
import {
  callerFor,
  closeTestDb,
  createNutritionist,
  createPatient,
  createProfile,
  createSubscription,
  createUser,
  hasDb,
  linkPatient,
  recordConversions,
  withRollback,
} from "../test/harness";
import type { AuthUser } from "../trpc";

// A Profissional está fora de oferta, mas a troca entre faixas pagas continua no código: aqui ela volta à venda.
// A recusa da faixa fora de oferta fica em `subscription-offer.test.ts`.
vi.mock("@nutrindo/core", async (original) => ({ ...(await original<typeof import("@nutrindo/core")>()), isOfferedPlan: () => true }));

const DAY = 86_400_000;

/** Cartão como o formulário devolve (CPF com pontuação: o servidor guarda só os dígitos para a cobrança). */
function card(token: string): CardInput {
  return { token, paymentMethodId: "visa", identification: { type: "CPF", number: "123.456.789-09" } };
}

async function rowsOf(tx: Database, nutritionistId: string) {
  return tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.nutritionistId, nutritionistId));
}

/** Nutricionista com assinatura ativa (no banco e no Mercado Pago falso). */
async function activeNutri(tx: Database, opts: Parameters<typeof createSubscription>[2] = {}) {
  const nutri = await createNutritionist(tx);
  const fake = createFakeBilling();
  const row = await createSubscription(tx, nutri.id, opts);
  fake.put(row.mpPreapprovalId, { nextPaymentDate: row.nextPaymentDate });
  return { nutri, fake, row, caller: callerFor(tx, nutri, { billing: fake.gateway }) };
}

describe.skipIf(!hasDb)("subscription", () => {
  afterAll(closeTestDb);

  it("sem assinatura, a view é a gratuita", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      expect(await callerFor(tx, nutri).subscription.get()).toEqual({
        planId: "inicial",
        status: "free",
        method: null,
        nextChargeAt: null,
        scheduledPlanId: null,
        scheduledAt: null,
        overdueSince: null,
        overdueUntil: null,
        paidUntil: null,
        pending: null,
        upgrade: null,
      });
    }));

  it("startCheckout cria a assinatura autorizada com o cartão e o e-mail da sessão; uma segunda substitui a recusada", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      expect(await caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" })).toEqual({ ok: true });
      const sent = fake.preapprovals.get("pre-1")!;
      expect(sent).toMatchObject({
        status: "authorized",
        payerEmail: nutri.email,
        cardToken: "tok-1",
        amount: 65,
        backUrl: "http://127.0.0.1:3200/configuracoes",
      });
      const [row] = await rowsOf(tx, nutri.id);
      expect(row).toMatchObject({ status: "pending", planId: "essencial", mpPreapprovalId: "pre-1" });
      expect(row).not.toHaveProperty("initPoint");
      expect(sent.externalReference).toBe(row!.id);
      expect(await caller.subscription.get()).toMatchObject({ planId: "inicial", status: "free", pending: { planId: "essencial", state: "processando" } });

      // Primeira cobrança recusada: a pessoa tenta com outro cartão.
      await tx.update(schema.subscriptions).set({ overdueSince: new Date() }).where(eq(schema.subscriptions.id, row!.id));
      expect(await caller.subscription.get()).toMatchObject({ pending: { planId: "essencial", state: "recusado" } });
      await caller.subscription.startCheckout({ planId: "profissional", cardToken: "tok-2" });
      expect(fake.preapprovals.get("pre-1")?.status).toBe("canceled");
      const rows = await rowsOf(tx, nutri.id);
      expect(rows.map((r) => [r.mpPreapprovalId, r.status]).sort()).toEqual([
        ["pre-1", "canceled"],
        ["pre-2", "pending"],
      ]);
      expect(rows.find((r) => r.mpPreapprovalId === "pre-1")?.paidUntil).toBeNull();
    }));

  it("com MP_TEST_PAYER_EMAIL, o Mercado Pago recebe o e-mail de teste como pagador (assinatura, cartão e Pix); sem ela, o da sessão", () =>
    withRollback(async (tx) => {
      const testPayerEmail = "test_user_123@testuser.com";
      /** Gateway falso que registra o e-mail do pagador da assinatura, do cartão e do Pix. */
      function recording(fake: ReturnType<typeof createFakeBilling>) {
        const emails: string[] = [];
        const gateway: BillingGateway = {
          ...fake.gateway,
          createPreapproval: (input) => (emails.push(input.payerEmail), fake.gateway.createPreapproval(input)),
          createCardOrder: (input) => (emails.push(input.payerEmail), fake.gateway.createCardOrder(input)),
          createPixOrder: (input) => (emails.push(input.payerEmail), fake.gateway.createPixOrder(input)),
        };
        return { emails, gateway };
      }
      const callerWith = (user: AuthUser, gateway: BillingGateway, email?: string | null) =>
        createCaller({ db: tx, user, appUrl: "http://127.0.0.1:3200", email: null, billing: gateway, testPayerEmail: email });

      // Um só Mercado Pago falso nas contratações: o id da assinatura é único no banco.
      const checkoutFake = createFakeBilling();
      for (const [i, email, expected] of [
        [1, testPayerEmail, (_: AuthUser) => testPayerEmail],
        [2, null, (user: AuthUser) => user.email],
        [3, undefined, (user: AuthUser) => user.email],
      ] as const) {
        const nutri = await createNutritionist(tx);
        const checkout = recording(checkoutFake);
        await callerWith(nutri, checkout.gateway, email).subscription.startCheckout({ planId: "essencial", cardToken: `tok-${i}` });
        expect(checkout.emails).toEqual([expected(nutri)]);

        const active = await activeNutri(tx);
        const upgrade = recording(active.fake);
        const caller = callerWith(active.nutri, upgrade.gateway, email);
        await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
        await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-2") } });
        expect(upgrade.emails).toEqual([expected(active.nutri), expected(active.nutri)]);
      }
    }));

  it("startCheckout recusa a gratuita, quem já assina, token ausente, e falha fechada sem gateway ou sem APP_URL", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const input = { planId: "essencial" as const, cardToken: "tok-1" };
      await expect(callerFor(tx, nutri, { billing: fake.gateway }).subscription.startCheckout({ ...input, planId: "inicial" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      for (const cardToken of ["", "   ", "tok com espaço"]) {
        await expect(callerFor(tx, nutri, { billing: fake.gateway }).subscription.startCheckout({ ...input, cardToken })).rejects.toMatchObject({
          code: "BAD_REQUEST",
        });
      }
      await expect(callerFor(tx, nutri).subscription.startCheckout(input)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      const noAppUrl = createCaller({ db: tx, user: nutri, appUrl: "", email: null, billing: fake.gateway });
      await expect(noAppUrl.subscription.startCheckout(input)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      expect(fake.calls).toEqual([]);

      const { caller } = await activeNutri(tx);
      await expect(caller.subscription.startCheckout(input)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Você já tem uma assinatura ativa. Mude de faixa em Meu plano.",
      });
    }));

  it("startCheckout com cartão recusado na criação (ou token reaproveitado) responde CARD_NOT_ACCEPTED e não grava", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      await expect(caller.subscription.startCheckout({ planId: "essencial", cardToken: "invalido-1" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: CARD_NOT_ACCEPTED,
      });
      expect(await rowsOf(tx, nutri.id)).toEqual([]);
      expect(fake.preapprovals.size).toBe(0);

      // Token já usado em outra conta: o Mercado Pago recusa de novo.
      const other = await createNutritionist(tx);
      await callerFor(tx, other, { billing: fake.gateway }).subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" });
      await expect(caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" })).rejects.toMatchObject({ message: CARD_NOT_ACCEPTED });
      expect(await rowsOf(tx, nutri.id)).toEqual([]);
    }));

  it("startCheckout: falha ao gravar depois de criar no Mercado Pago cancela a assinatura lá", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const create = fake.gateway.createPreapproval;
      // Assinatura com o mesmo id no Mercado Pago já gravada: a inserção nova viola a unicidade.
      fake.gateway.createPreapproval = async (input) => ({ ...(await create(input)), id: "pre-repetido" });
      fake.put("pre-repetido", { chargedQuantity: 0 });
      const other = await createNutritionist(tx);
      await createSubscription(tx, other.id, { mpPreapprovalId: "pre-repetido" });
      const errors: unknown[] = [];
      const original = console.error;
      console.error = (...args: unknown[]) => errors.push(args.join(" "));
      try {
        // A transação da API é um savepoint aqui: a falha desfaz só ela.
        await expect(callerFor(tx, nutri, { billing: fake.gateway }).subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" })).rejects.toBeTruthy();
      } finally {
        console.error = original;
      }
      expect(fake.calls).toContain("cancel:pre-repetido");
      expect(errors.join("\n")).toContain("pre-repetido");
      expect(errors.join("\n")).not.toContain(nutri.email);
    }));

  it("get com contratação pendente confere no Mercado Pago e já mostra a faixa nova", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      await caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" });
      const next = new Date(Date.now() + 30 * DAY);
      Object.assign(fake.preapprovals.get("pre-1")!, { status: "authorized", chargedQuantity: 1, nextPaymentDate: next });
      expect(await caller.subscription.get()).toMatchObject({ planId: "essencial", status: "active", method: "cartao", pending: null });
    }));

  it("eventos: a ativação vista na leitura dispara assinatura_paga uma vez; a subida no cartão dispara faixa_alterada", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const { events, track } = recordConversions();
      const caller = callerFor(tx, nutri, { billing: fake.gateway, conversions: track });
      await caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" });
      expect(events).toEqual([]);
      Object.assign(fake.preapprovals.get("pre-1")!, { status: "authorized", chargedQuantity: 1, nextPaymentDate: new Date(Date.now() + 30 * DAY) });
      await caller.subscription.get();
      await caller.subscription.get();
      expect(events).toEqual([{ name: "assinatura_paga", props: { faixa: "essencial", origem: "direto" } }]);

      await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-2") } });
      await caller.subscription.get();
      expect(events).toEqual([
        { name: "assinatura_paga", props: { faixa: "essencial", origem: "direto" } },
        { name: "faixa_alterada", props: { faixa: "profissional" } },
      ]);
    }));

  it("regularize troca o cartão da assinatura em atraso; sem atraso ou com cartão recusado, BAD_REQUEST", () =>
    withRollback(async (tx) => {
      const late = await activeNutri(tx, { overdueSince: new Date(Date.now() - 2 * DAY) });
      expect(await late.caller.subscription.regularize({ cardToken: "tok-1" })).toEqual({ ok: true });
      expect(late.fake.calls).toEqual([`card:${late.row.mpPreapprovalId}`]);
      expect(late.fake.preapprovals.get(late.row.mpPreapprovalId)?.cardToken).toBe("tok-1");
      // Nada muda no banco: o atraso some quando o Mercado Pago aprovar a cobrança.
      const [saved] = await rowsOf(tx, late.row.nutritionistId);
      expect(saved!.overdueSince).not.toBeNull();
      await expect(late.caller.subscription.regularize({ cardToken: "tok-1" })).rejects.toMatchObject({ code: "BAD_REQUEST", message: CARD_NOT_ACCEPTED });
      await expect(late.caller.subscription.regularize({ cardToken: "" })).rejects.toMatchObject({ code: "BAD_REQUEST" });

      const { caller, fake } = await activeNutri(tx);
      await expect(caller.subscription.regularize({ cardToken: "tok-2" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Não há pagamento para regularizar.",
      });
      expect(fake.calls).toEqual([]);
    }));

  it("upgradeQuote calcula a diferença com a data do Mercado Pago; upgrade com Pix grava a troca e devolve o mesmo Pix de novo", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake, row } = await activeNutri(tx);
      // A data do banco está velha; vale a do Mercado Pago.
      const next = new Date(Date.now() + 20 * DAY);
      fake.preapprovals.get(row.mpPreapprovalId)!.nextPaymentDate = next;
      const expected = prorateUpgrade({
        fromPrice: 65,
        toPrice: 150,
        today: toISODateIn(new Date(), APP_TIME_ZONE),
        nextCharge: toISODateIn(next, APP_TIME_ZONE),
      });
      const quote = await caller.subscription.upgradeQuote({ planId: "profissional" });
      expect(quote).toMatchObject({ ...expected, planId: "profissional", chargeNow: true, nextChargeAt: toISODateIn(next, APP_TIME_ZONE) });

      // Sem forma de pagamento, não cria nada.
      await expect(caller.subscription.upgrade({ planId: "profissional" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Escolha a forma de pagamento.",
      });

      const result = await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
      const [change] = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(change).toMatchObject({
        status: "pending",
        method: "pix",
        fromPlanId: "essencial",
        toPlanId: "profissional",
        amountCents: Math.round(expected.amount * 100),
        cycleEnd: next,
      });
      expect(result).toEqual({
        kind: "pix",
        pix: { qrCode: change!.pixQrCode, qrCodeBase64: "cXItZmFrZQ==", expiresAt: change!.expiresAt.toISOString() },
      });
      expect(change!.expiresAt.getTime() - Date.now()).toBeGreaterThan(50 * 60_000);
      expect(fake.calls.filter((c) => c.startsWith("pix:"))).toEqual([`pix:${change!.id}:${expected.amount}`]);
      // Sem pagamento, nada muda: nem a faixa nem o valor da assinatura.
      expect(fake.calls.some((c) => c.startsWith("update:"))).toBe(false);
      expect(await caller.subscription.get()).toMatchObject({ planId: "essencial", upgrade: { planId: "profissional", amount: expected.amount } });

      // De novo, no mesmo ciclo e valor: o mesmo Pix, sem gerar outro no Mercado Pago.
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } })).toEqual(result);
      expect(fake.calls.filter((c) => c.startsWith("pix:") || c.startsWith("cancelorder:"))).toHaveLength(1);
      expect(await caller.subscription.upgradePix({ planId: "profissional" })).toEqual(result.kind === "pix" ? result.pix : null);
      expect(await caller.subscription.upgradePix({ planId: "essencial" })).toBeNull();

      // Pix pago: a leitura consulta a order gravada na troca, libera a faixa e muda o valor mensal.
      expect(change!.mpOrderId).toBe([...fake.orders.keys()][0]);
      fake.pay(change!.id);
      expect(await caller.subscription.get()).toMatchObject({ planId: "profissional", upgrade: null });
      expect(fake.calls).toContain(`update:${row.mpPreapprovalId}:150`);
      expect(await caller.subscription.upgradePix({ planId: "profissional" })).toBeNull();
    }));

  it("upgrade com cartão aprovado libera a faixa na hora, com o e-mail da sessão e o documento só com dígitos", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake, row } = await activeNutri(tx);
      const result = await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } });
      expect(result).toEqual({ kind: "approved" });
      expect(await caller.subscription.get()).toMatchObject({ planId: "profissional", upgrade: null });
      expect(fake.calls).toContain(`update:${row.mpPreapprovalId}:150`);
      const [request] = [...fake.cardRequests.values()];
      expect(request).toMatchObject({
        payerEmail: nutri.email,
        card: { token: "tok-1", paymentMethodId: "visa", identification: { type: "CPF", number: "12345678909" } },
      });
      const [change] = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(change).toMatchObject({ status: "applied", method: "card" });
      expect(request!.idempotencyKey.startsWith(`${change!.id}-`)).toBe(true);
      expect(request!.idempotencyKey).not.toContain("tok-1");

      // Reenvio depois de aprovado: nenhuma segunda cobrança.
      await expect(caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(fake.orders.size).toBe(1);
    }));

  it("upgrade com cartão recusado devolve a mensagem própria; o reenvio do mesmo token dá a mesma order; outro cartão usa a mesma troca", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake } = await activeNutri(tx);
      fake.setCardOutcome({ status: "failed", statusDetail: "insufficient_amount" });
      const rejected = { kind: "rejected", message: "O cartão não tem limite suficiente para este valor. Tente com outro cartão." };
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } })).toEqual(rejected);
      const [first] = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(first).toMatchObject({ status: "pending", method: "card", mpOrderId: [...fake.orders.keys()][0] });
      expect(await caller.subscription.get()).toMatchObject({ planId: "essencial" });

      // Duplo clique: a mesma chave de idempotência, a mesma order.
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } })).toEqual(rejected);
      expect(fake.orders.size).toBe(1);

      fake.setCardOutcome({ status: "processed", statusDetail: "accredited" });
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-2") } })).toEqual({ kind: "approved" });
      const changes = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({ id: first!.id, status: "applied" });
      expect(fake.orders.size).toBe(2);
    }));

  it("upgrade com cartão em análise: a faixa só muda quando o Mercado Pago aprovar", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake } = await activeNutri(tx);
      fake.setCardOutcome({ status: "processing", statusDetail: "in_process" });
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } })).toEqual({ kind: "processing" });
      expect(await caller.subscription.get()).toMatchObject({ planId: "essencial", upgrade: { planId: "profissional" } });
      // Enquanto em análise, outra tentativa na mesma troca é recusada.
      await expect(caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "O pagamento da diferença ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.",
      });
      const [change] = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      const [order] = [...fake.orders.values()];
      Object.assign(order!, { status: "processed", dateApproved: new Date() });
      expect(change!.id).toBe(order!.externalReference);
      expect(await caller.subscription.get()).toMatchObject({ planId: "profissional", upgrade: null });
    }));

  it("upgrade: Pix gerado e depois cartão na mesma troca cancela o Pix antes de cobrar", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake } = await activeNutri(tx);
      await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
      const [pix] = [...fake.orders.values()];
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } })).toEqual({ kind: "approved" });
      const cancelAt = fake.calls.indexOf(`cancelorder:${pix!.id}`);
      expect(cancelAt).toBeGreaterThan(-1);
      expect(cancelAt).toBeLessThan(fake.calls.findIndex((c) => c.startsWith("cardorder:")));
      expect(pix!.status).toBe("canceled");
      const changes = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({ status: "applied", method: "card", pixQrCode: null, pixQrCodeBase64: null });
    }));

  it("upgrade: Pix, cartão recusado e Pix de novo na mesma troca gera um Pix novo (o cancelado não volta)", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake } = await activeNutri(tx);
      const first = await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
      fake.setCardOutcome({ status: "failed", statusDetail: "rejected_by_issuer" });
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } })).toMatchObject({
        kind: "rejected",
      });
      expect(await caller.subscription.upgradePix({ planId: "profissional" })).toBeNull();
      const second = await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
      expect(second).toMatchObject({ kind: "pix" });
      expect(second).not.toEqual(first);
      const pix = [...fake.orders.values()].filter((o) => o.method === "pix");
      expect(pix.map((o) => o.status)).toEqual(["canceled", "action_required"]);
      expect(await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id))).toHaveLength(1);
    }));

  it("upgrade: Pix e depois cartão não aceito (400) na mesma troca: o Pix cancelado não volta para a tela", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake } = await activeNutri(tx);
      await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
      const [pix] = [...fake.orders.values()];
      await expect(
        caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("invalido-1") } }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message: CARD_NOT_ACCEPTED });
      expect(pix!.status).toBe("canceled");
      expect(await caller.subscription.upgradePix({ planId: "profissional" })).toBeNull();
      const [change] = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(change).toMatchObject({ status: "pending", pixQrCode: null, pixQrCodeBase64: null });
      const again = await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
      expect(again).toMatchObject({ kind: "pix" });
      expect([...fake.orders.values()].filter((o) => o.method === "pix").map((o) => o.status)).toEqual(["canceled", "action_required"]);
    }));

  it("upgrade: cartão recusado sem a order na resposta (402) devolve a recusa e a troca guarda a order anterior", () =>
    withRollback(async (tx) => {
      const { nutri, caller, fake } = await activeNutri(tx);
      await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } });
      const [pix] = [...fake.orders.values()];
      fake.setCardOutcome({ status: "failed", statusDetail: "insufficient_amount", withoutOrder: true });
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } })).toEqual({
        kind: "rejected",
        message: "O cartão não tem limite suficiente para este valor. Tente com outro cartão.",
      });
      const [change] = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(change).toMatchObject({ status: "pending", method: "card", mpOrderId: pix!.id });
      expect(pix!.status).toBe("canceled");
      expect(await caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } })).toMatchObject({ kind: "pix" });
    }));

  it("upgrade: abaixo do mínimo, a subida fica para a próxima cobrança, já no valor novo", () =>
    withRollback(async (tx) => {
      const { caller, fake, row } = await activeNutri(tx);
      const next = new Date(Date.now() + DAY);
      fake.preapprovals.get(row.mpPreapprovalId)!.nextPaymentDate = next;
      expect(await caller.subscription.upgradeQuote({ planId: "profissional" })).toMatchObject({ chargeNow: false, remainingDays: 1 });
      expect(await caller.subscription.upgrade({ planId: "profissional" })).toEqual({ kind: "scheduled" });
      expect(fake.orders.size).toBe(0);
      expect(fake.calls).toContain(`update:${row.mpPreapprovalId}:150`);
      expect(await caller.subscription.get()).toMatchObject({
        planId: "essencial",
        scheduledPlanId: "profissional",
        scheduledAt: toISODateIn(next, APP_TIME_ZONE),
      });
    }));

  it("upgrade recusa em atraso, faixa menor, cartão inválido e pagamento anterior em processamento", () =>
    withRollback(async (tx) => {
      const late = await activeNutri(tx, { overdueSince: new Date(Date.now() - 2 * DAY) });
      await expect(late.caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Regularize o pagamento antes de mudar de faixa.",
      });
      expect(late.fake.calls).toEqual([]);

      const { nutri, caller, fake, row } = await activeNutri(tx);
      await expect(caller.subscription.upgrade({ planId: "essencial", payment: { method: "pix" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: { ...card("tok-1"), identification: { type: "CPF", number: "123" } } } }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("") } })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      // Token recusado pelo Mercado Pago: a troca nova é desfeita.
      await expect(caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("invalido-1") } })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: CARD_NOT_ACCEPTED,
      });
      expect(await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id))).toEqual([]);

      fake.setCardOutcome({ status: "processing", statusDetail: "pending_review_manual" });
      await caller.subscription.upgrade({ planId: "profissional", payment: { method: "card", card: card("tok-1") } });
      // O ciclo mudou no Mercado Pago: a troca anterior não serve, mas o pagamento dela ainda está em análise.
      fake.preapprovals.get(row.mpPreapprovalId)!.nextPaymentDate = new Date(Date.now() + 25 * DAY);
      await expect(caller.subscription.upgrade({ planId: "profissional", payment: { method: "pix" } })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "O pagamento da diferença ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.",
      });
    }));

  it("startCheckout não substitui a contratação autorizada ainda sem resultado, nem a já cobrada", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      await caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" });
      const refused = {
        code: "BAD_REQUEST",
        message: "O pagamento da sua assinatura anterior ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.",
      };
      // Duplo clique: a segunda requisição não cria outra assinatura.
      await expect(caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-2" })).rejects.toMatchObject(refused);
      fake.preapprovals.get("pre-1")!.chargedQuantity = 1;
      const [row] = await rowsOf(tx, nutri.id);
      await tx.update(schema.subscriptions).set({ overdueSince: new Date() }).where(eq(schema.subscriptions.id, row!.id));
      await expect(caller.subscription.startCheckout({ planId: "profissional", cardToken: "tok-3" })).rejects.toMatchObject(refused);
      expect(fake.calls).not.toContain("cancel:pre-1");
      expect(fake.preapprovals.size).toBe(1);
      const rows = await rowsOf(tx, nutri.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: "pending", mpPreapprovalId: "pre-1" });
    }));

  it("startCheckout com o atraso vencido encerra a assinatura antiga e abre a nova", () =>
    withRollback(async (tx) => {
      const { caller, fake, row } = await activeNutri(tx, { overdueSince: new Date(Date.now() - 16 * DAY) });
      await caller.subscription.startCheckout({ planId: "essencial", cardToken: "tok-1" });
      expect(fake.preapprovals.get(row.mpPreapprovalId)?.status).toBe("canceled");
      const rows = await rowsOf(tx, row.nutritionistId);
      expect(rows.map((r) => r.status).sort()).toEqual(["canceled", "pending"]);
    }));

  it("scheduleDowngrade muda o valor e mantém a faixa até a próxima cobrança; cancelScheduledChange desfaz", () =>
    withRollback(async (tx) => {
      // A data do banco está no passado (webhook perdido); vale a do Mercado Pago.
      const { caller, fake, row } = await activeNutri(tx, { planId: "profissional", nextPaymentDate: new Date(Date.now() - 2 * DAY) });
      const next = new Date(Date.now() + 28 * DAY);
      fake.preapprovals.get(row.mpPreapprovalId)!.nextPaymentDate = next;
      const view = await caller.subscription.scheduleDowngrade({ planId: "essencial" });
      expect(fake.calls).toContain(`update:${row.mpPreapprovalId}:65`);
      expect(view).toMatchObject({ planId: "profissional", scheduledPlanId: "essencial", scheduledAt: toISODateIn(next, APP_TIME_ZONE) });
      expect(view.scheduledAt).toBe(view.nextChargeAt);
      await expect(caller.subscription.scheduleDowngrade({ planId: "inicial" })).rejects.toMatchObject({ code: "BAD_REQUEST" });

      const undone = await caller.subscription.cancelScheduledChange();
      expect(fake.calls.at(-1)).toBe(`update:${row.mpPreapprovalId}:150`);
      expect(undone).toMatchObject({ planId: "profissional", scheduledPlanId: null, scheduledAt: null });
    }));

  it("cancel encerra no Mercado Pago e a faixa paga vale até o fim do período; em atraso, acaba agora", () =>
    withRollback(async (tx) => {
      const { caller, fake, row } = await activeNutri(tx);
      const view = await caller.subscription.cancel();
      expect(fake.preapprovals.get(row.mpPreapprovalId)?.status).toBe("canceled");
      expect(view).toMatchObject({ planId: "essencial", status: "canceled", method: "cartao", nextChargeAt: null });
      expect(view.paidUntil).not.toBeNull();
      const [saved] = await rowsOf(tx, row.nutritionistId);
      expect(saved).toMatchObject({ status: "canceled", paidUntil: row.nextPaymentDate });

      const late = await activeNutri(tx, { overdueSince: new Date(Date.now() - 2 * DAY) });
      expect(await late.caller.subscription.cancel()).toMatchObject({ planId: "inicial", status: "free" });
      const [lateRow] = await rowsOf(tx, late.row.nutritionistId);
      expect(lateRow!.paidUntil!.getTime()).toBeLessThanOrEqual(Date.now());
    }));

  it("cada um só vê a própria assinatura; paciente recebe FORBIDDEN e anônimo UNAUTHORIZED", () =>
    withRollback(async (tx) => {
      const { nutri } = await activeNutri(tx, { planId: "profissional" });
      const other = await createNutritionist(tx);
      expect(await callerFor(tx, other).subscription.get()).toMatchObject({ planId: "inicial", status: "free" });
      expect(await callerFor(tx, nutri).subscription.get()).toMatchObject({ planId: "profissional" });

      const user = await createUser(tx);
      await createProfile(tx, user, { defaultArea: "patient" });
      await linkPatient(tx, await createPatient(tx, nutri.id), user);
      await expect(callerFor(tx, user).subscription.get()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerFor(tx, null).subscription.get()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }));
});
