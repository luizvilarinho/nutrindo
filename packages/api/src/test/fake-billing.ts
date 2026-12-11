import { BillingGatewayError, type BillingGateway, type MpInvoice, type MpPayment, type MpPreapproval } from "../billing/gateway";

export type FakePreapproval = MpPreapproval & { initPoint: string; payerEmail: string; backUrl: string };
export type FakePreference = { id: string; title: string; externalReference: string; amount: number; backUrl: string; expiresAt: Date; initPoint: string };

/** Mercado Pago falso, em memória e sem rede. `calls` registra cada chamada (ex.: "update:pre-1:150"). */
export function createFakeBilling() {
  const preapprovals = new Map<string, FakePreapproval>();
  const invoices = new Map<string, MpInvoice>();
  const preferences = new Map<string, FakePreference>();
  const payments = new Map<string, MpPayment>();
  const calls: string[] = [];
  let seq = 0;

  function find(id: string): FakePreapproval {
    const p = preapprovals.get(id);
    if (!p) throw new BillingGatewayError(404, "Mercado Pago: assinatura não encontrada");
    return p;
  }

  const gateway: BillingGateway = {
    async createPreapproval(input) {
      const id = `pre-${++seq}`;
      calls.push(`create:${id}:${input.amount}`);
      const initPoint = `https://mp.test/checkout?preapproval_id=${id}`;
      preapprovals.set(id, {
        id,
        status: "pending",
        externalReference: input.externalReference,
        nextPaymentDate: null,
        amount: input.amount,
        chargedQuantity: 0,
        lastChargedDate: null,
        initPoint,
        payerEmail: input.payerEmail,
        backUrl: input.backUrl,
      });
      return { id, initPoint };
    },
    async getPreapproval(id) {
      calls.push(`get:${id}`);
      const { initPoint: _i, payerEmail: _p, backUrl: _b, ...mp } = find(id);
      return mp;
    },
    async updateAmount(id, amount) {
      calls.push(`update:${id}:${amount}`);
      find(id).amount = amount;
    },
    async cancelPreapproval(id) {
      calls.push(`cancel:${id}`);
      find(id).status = "canceled";
    },
    async getInvoice(id) {
      calls.push(`invoice:${id}`);
      const invoice = invoices.get(id);
      if (!invoice) throw new BillingGatewayError(404, "Mercado Pago: fatura não encontrada");
      return invoice;
    },
    async createPreference(input) {
      const id = `pref-${++seq}`;
      calls.push(`preference:${id}:${input.amount}`);
      const initPoint = `https://mp.test/pay?pref_id=${id}`;
      preferences.set(id, { ...input, id, initPoint });
      return { id, initPoint };
    },
    async getPayment(id) {
      calls.push(`payment:${id}`);
      const payment = payments.get(id);
      if (!payment) throw new BillingGatewayError(404, "Mercado Pago: pagamento não encontrado");
      return payment;
    },
    async searchPayments(externalReference) {
      calls.push(`search:${externalReference}`);
      return [...payments.values()].filter((p) => p.externalReference === externalReference);
    },
  };

  /** Põe uma assinatura no Mercado Pago falso (por padrão `authorized`, já cobrada uma vez). */
  function put(id: string, patch: Partial<FakePreapproval> = {}): FakePreapproval {
    const p: FakePreapproval = {
      id,
      status: "authorized",
      externalReference: null,
      nextPaymentDate: null,
      amount: 65,
      chargedQuantity: 1,
      lastChargedDate: null,
      initPoint: `https://mp.test/checkout?preapproval_id=${id}`,
      payerEmail: "pagador@exemplo.test",
      backUrl: "",
      ...patch,
    };
    preapprovals.set(id, p);
    return p;
  }

  /** Paga a preferência com aquele `external_reference` (por padrão aprovado, no valor dela, em reais). */
  function pay(externalReference: string, patch: Partial<MpPayment> = {}): MpPayment {
    const preference = [...preferences.values()].find((p) => p.externalReference === externalReference);
    const payment: MpPayment = {
      id: `pay-${externalReference.slice(0, 8)}-${++seq}`,
      status: "approved",
      externalReference,
      amount: preference?.amount ?? null,
      currency: "BRL",
      dateApproved: new Date(),
      ...patch,
    };
    payments.set(payment.id, payment);
    return payment;
  }

  return { gateway, preapprovals, invoices, preferences, payments, calls, put, pay };
}
