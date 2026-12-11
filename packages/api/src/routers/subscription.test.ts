import { APP_TIME_ZONE, prorateUpgrade, toISODateIn } from "@nutrindo/core";
import { schema, type Database } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { BillingGatewayError } from "../billing/gateway";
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
  withRollback,
} from "../test/harness";

const DAY = 86_400_000;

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

  it("startCheckout cria a contratação pendente; uma segunda substitui a anterior", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      const { url } = await caller.subscription.startCheckout({ planId: "essencial", payerEmail: " Pagador@Exemplo.test " });
      expect(url).toBe("https://mp.test/checkout?preapproval_id=pre-1");
      const sent = fake.preapprovals.get("pre-1")!;
      expect(sent).toMatchObject({ payerEmail: "pagador@exemplo.test", amount: 65, backUrl: "http://127.0.0.1:3200/configuracoes/pagamento/retorno" });
      const [row] = await rowsOf(tx, nutri.id);
      expect(row).toMatchObject({ status: "pending", planId: "essencial", mpPreapprovalId: "pre-1", initPoint: url });
      expect(sent.externalReference).toBe(row!.id);
      expect(await caller.subscription.get()).toMatchObject({ planId: "inicial", status: "free", pending: { planId: "essencial", state: "processando" } });

      await caller.subscription.startCheckout({ planId: "profissional", payerEmail: "pagador@exemplo.test" });
      expect(fake.preapprovals.get("pre-1")?.status).toBe("canceled");
      const rows = await rowsOf(tx, nutri.id);
      expect(rows.map((r) => [r.mpPreapprovalId, r.status]).sort()).toEqual([
        ["pre-1", "canceled"],
        ["pre-2", "pending"],
      ]);
      expect(rows.find((r) => r.mpPreapprovalId === "pre-1")?.paidUntil).toBeNull();
    }));

  it("startCheckout recusa a gratuita, quem já assina, e falha fechada sem gateway ou sem APP_URL", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const input = { planId: "essencial" as const, payerEmail: "pagador@exemplo.test" };
      await expect(callerFor(tx, nutri, { billing: fake.gateway }).subscription.startCheckout({ ...input, planId: "inicial" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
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

  it("startCheckout com e-mail recusado pelo Mercado Pago responde BAD_REQUEST e não grava", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      fake.gateway.createPreapproval = () => Promise.reject(new BillingGatewayError(400, "Mercado Pago: criar assinatura falhou"));
      await expect(
        callerFor(tx, nutri, { billing: fake.gateway }).subscription.startCheckout({ planId: "essencial", payerEmail: "outro@exemplo.test" }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "O Mercado Pago não aceitou este e-mail. Confira se é o e-mail da sua conta no Mercado Pago." });
      expect(await rowsOf(tx, nutri.id)).toEqual([]);
    }));

  it("get com contratação pendente confere no Mercado Pago e já mostra a faixa nova", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      await caller.subscription.startCheckout({ planId: "essencial", payerEmail: "pagador@exemplo.test" });
      const next = new Date(Date.now() + 30 * DAY);
      Object.assign(fake.preapprovals.get("pre-1")!, { status: "authorized", chargedQuantity: 1, nextPaymentDate: next });
      expect(await caller.subscription.get()).toMatchObject({ planId: "essencial", status: "active", method: "cartao", pending: null });
    }));

  it("upgradeQuote calcula a diferença com a data do Mercado Pago; upgrade grava a troca e devolve o Checkout Pro", () =>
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

      const { url } = await caller.subscription.upgrade({ planId: "profissional" });
      const [preference] = [...fake.preferences.values()];
      expect(url).toBe(preference!.initPoint);
      expect(preference).toMatchObject({ amount: expected.amount, backUrl: "http://127.0.0.1:3200/configuracoes/pagamento/retorno" });
      const [change] = await tx.select().from(schema.planChanges).where(eq(schema.planChanges.nutritionistId, nutri.id));
      expect(change).toMatchObject({
        id: preference!.externalReference,
        status: "pending",
        fromPlanId: "essencial",
        toPlanId: "profissional",
        amountCents: Math.round(expected.amount * 100),
        cycleEnd: next,
      });
      expect(change!.expiresAt.getTime() - Date.now()).toBeGreaterThan(50 * 60_000);
      // Sem pagamento, nada muda: nem a faixa nem o valor da assinatura.
      expect(fake.calls.some((c) => c.startsWith("update:"))).toBe(false);
      const view = await caller.subscription.get();
      expect(view).toMatchObject({ planId: "essencial", upgrade: { planId: "profissional", amount: expected.amount } });

      // De novo, no mesmo ciclo e valor: o mesmo link, sem outra troca.
      expect((await caller.subscription.upgrade({ planId: "profissional" })).url).toBe(url);
      expect(fake.preferences.size).toBe(1);

      // Pago e aprovado: o retorno (get) acha o pagamento, libera a faixa e muda o valor mensal.
      fake.pay(change!.id);
      expect(await caller.subscription.get()).toMatchObject({ planId: "profissional", upgrade: null });
      expect(fake.calls).toContain(`update:${row.mpPreapprovalId}:150`);
    }));

  it("upgrade: abaixo do mínimo, a subida fica para a próxima cobrança, já no valor novo", () =>
    withRollback(async (tx) => {
      const { caller, fake, row } = await activeNutri(tx);
      const next = new Date(Date.now() + DAY);
      fake.preapprovals.get(row.mpPreapprovalId)!.nextPaymentDate = next;
      expect(await caller.subscription.upgradeQuote({ planId: "profissional" })).toMatchObject({ chargeNow: false, remainingDays: 1 });
      expect(await caller.subscription.upgrade({ planId: "profissional" })).toEqual({ url: null });
      expect(fake.preferences.size).toBe(0);
      expect(fake.calls).toContain(`update:${row.mpPreapprovalId}:150`);
      expect(await caller.subscription.get()).toMatchObject({
        planId: "essencial",
        scheduledPlanId: "profissional",
        scheduledAt: toISODateIn(next, APP_TIME_ZONE),
      });
    }));

  it("upgrade recusa em atraso, faixa menor e pagamento anterior em processamento", () =>
    withRollback(async (tx) => {
      const late = await activeNutri(tx, { overdueSince: new Date(Date.now() - 2 * DAY) });
      await expect(late.caller.subscription.upgrade({ planId: "profissional" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Regularize o pagamento antes de mudar de faixa.",
      });
      expect(late.fake.calls).toEqual([]);

      const { caller, fake, row } = await activeNutri(tx);
      await expect(caller.subscription.upgrade({ planId: "essencial" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await caller.subscription.upgrade({ planId: "profissional" });
      const [first] = [...fake.preferences.values()];
      fake.pay(first!.externalReference, { status: "in_process", dateApproved: null });
      // O ciclo mudou no Mercado Pago: a troca anterior não serve, mas o pagamento dela ainda está em análise.
      fake.preapprovals.get(row.mpPreapprovalId)!.nextPaymentDate = new Date(Date.now() + 25 * DAY);
      await expect(caller.subscription.upgrade({ planId: "profissional" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "O pagamento da diferença ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.",
      });
    }));

  it("startCheckout não substitui a contratação pendente que já foi paga ou autorizada no Mercado Pago", () =>
    withRollback(async (tx) => {
      const nutri = await createNutritionist(tx);
      const fake = createFakeBilling();
      const caller = callerFor(tx, nutri, { billing: fake.gateway });
      await caller.subscription.startCheckout({ planId: "essencial", payerEmail: "pagador@exemplo.test" });
      fake.preapprovals.get("pre-1")!.status = "authorized";
      await expect(caller.subscription.startCheckout({ planId: "profissional", payerEmail: "pagador@exemplo.test" })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "O pagamento da sua assinatura anterior ainda está sendo confirmado. Aguarde alguns minutos e confira em Meu plano.",
      });
      expect(fake.calls).not.toContain("cancel:pre-1");
      const [row] = await rowsOf(tx, nutri.id);
      expect(row).toMatchObject({ status: "pending", mpPreapprovalId: "pre-1" });
    }));

  it("startCheckout com o atraso vencido encerra a assinatura antiga e abre a nova", () =>
    withRollback(async (tx) => {
      const { caller, fake, row } = await activeNutri(tx, { overdueSince: new Date(Date.now() - 16 * DAY) });
      await caller.subscription.startCheckout({ planId: "essencial", payerEmail: "pagador@exemplo.test" });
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
