import {
  BillingGatewayError,
  type BillingGateway,
  type CardInput,
  type MpInvoice,
  type MpPayment,
  type MpPixPayment,
  type MpPreapproval,
} from "../billing/gateway";

export type FakePreapproval = MpPreapproval & { payerEmail: string; backUrl: string; cardToken: string | null };
export type FakeCardRequest = { payerEmail: string; card: CardInput; idempotencyKey: string };

/**
 * Mercado Pago falso, em memória e sem rede. `calls` registra cada chamada (ex.: "update:pre-1:150").
 * Token já usado ou começando com "invalido" é recusado com 400, como um cartão não aceito.
 */
export function createFakeBilling() {
  const preapprovals = new Map<string, FakePreapproval>();
  const invoices = new Map<string, MpInvoice>();
  const payments = new Map<string, MpPayment>();
  const byIdempotencyKey = new Map<string, MpPayment>();
  const cardRequests = new Map<string, FakeCardRequest>();
  const usedTokens = new Set<string>();
  const calls: string[] = [];
  let cardOutcome: { status: string; statusDetail: string } = { status: "approved", statusDetail: "accredited" };
  let seq = 0;

  function find(id: string): FakePreapproval {
    const p = preapprovals.get(id);
    if (!p) throw new BillingGatewayError(404, "Mercado Pago: assinatura não encontrada");
    return p;
  }

  function useToken(token: string) {
    if (usedTokens.has(token) || token.startsWith("invalido")) throw new BillingGatewayError(400, "Mercado Pago: cartão não aceito");
    usedTokens.add(token);
  }

  const gateway: BillingGateway = {
    async createPreapproval(input) {
      useToken(input.cardToken);
      const id = `pre-${++seq}`;
      calls.push(`create:${id}:${input.amount}`);
      preapprovals.set(id, {
        id,
        status: "authorized",
        externalReference: input.externalReference,
        nextPaymentDate: null,
        amount: input.amount,
        chargedQuantity: 0,
        lastChargedDate: null,
        payerEmail: input.payerEmail,
        backUrl: input.backUrl,
        cardToken: input.cardToken,
      });
      return { id, status: "authorized" };
    },
    async getPreapproval(id) {
      calls.push(`get:${id}`);
      const { payerEmail: _p, backUrl: _b, cardToken: _c, ...mp } = find(id);
      return mp;
    },
    async updateAmount(id, amount) {
      calls.push(`update:${id}:${amount}`);
      find(id).amount = amount;
    },
    async updateCard(id, cardToken) {
      const p = find(id);
      useToken(cardToken);
      calls.push(`card:${id}`);
      p.cardToken = cardToken;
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
    async createCardPayment(input) {
      const repeated = byIdempotencyKey.get(input.idempotencyKey);
      if (repeated) return repeated;
      useToken(input.card.token);
      calls.push(`cardpay:${input.externalReference}:${input.amount}`);
      const approved = cardOutcome.status === "approved";
      const payment: MpPayment = {
        id: `pay-${input.externalReference.slice(0, 8)}-${++seq}`,
        status: cardOutcome.status,
        statusDetail: cardOutcome.statusDetail,
        method: input.card.paymentMethodId,
        externalReference: input.externalReference,
        amount: input.amount,
        currency: "BRL",
        dateApproved: approved ? new Date() : null,
      };
      payments.set(payment.id, payment);
      byIdempotencyKey.set(input.idempotencyKey, payment);
      cardRequests.set(payment.id, { payerEmail: input.payerEmail, card: input.card, idempotencyKey: input.idempotencyKey });
      return payment;
    },
    async createPixPayment(input) {
      const repeated = byIdempotencyKey.get(input.idempotencyKey);
      if (repeated) return repeated as MpPixPayment;
      calls.push(`pix:${input.externalReference}:${input.amount}`);
      const id = `pay-${input.externalReference.slice(0, 8)}-${++seq}`;
      const payment: MpPixPayment = {
        id,
        status: "pending",
        statusDetail: "pending_waiting_transfer",
        method: "pix",
        externalReference: input.externalReference,
        amount: input.amount,
        currency: "BRL",
        dateApproved: null,
        qrCode: `pix-copia-e-cola-${id}`,
        qrCodeBase64: "cXItZmFrZQ==",
      };
      payments.set(id, payment);
      byIdempotencyKey.set(input.idempotencyKey, payment);
      return payment;
    },
    async cancelPayment(id) {
      calls.push(`cancelpay:${id}`);
      const payment = payments.get(id);
      if (!payment) throw new BillingGatewayError(404, "Mercado Pago: pagamento não encontrado");
      if (payment.status === "approved") throw new BillingGatewayError(400, "Mercado Pago: pagamento já aprovado");
      payment.status = "cancelled";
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
      payerEmail: "pagador@exemplo.test",
      backUrl: "",
      cardToken: null,
      ...patch,
    };
    preapprovals.set(id, p);
    return p;
  }

  /**
   * Paga a troca com aquele `external_reference` (por padrão aprovado). Com um pagamento pendente dela
   * (Pix), aprova esse mesmo; senão cria um no valor do último pagamento dela, em reais.
   */
  function pay(externalReference: string, patch: Partial<MpPayment> = {}): MpPayment {
    const mine = [...payments.values()].filter((p) => p.externalReference === externalReference);
    const pending = mine.find((p) => p.status === "pending");
    if (pending) {
      Object.assign(pending, { status: "approved", statusDetail: "accredited", dateApproved: new Date() }, patch);
      return pending;
    }
    const payment: MpPayment = {
      id: `pay-${externalReference.slice(0, 8)}-${++seq}`,
      status: "approved",
      statusDetail: "accredited",
      method: "visa",
      externalReference,
      amount: mine.at(-1)?.amount ?? null,
      currency: "BRL",
      dateApproved: new Date(),
      ...patch,
    };
    payments.set(payment.id, payment);
    return payment;
  }

  /** Resultado do próximo pagamento com cartão (padrão: aprovado). */
  function setCardOutcome(outcome: { status: string; statusDetail: string }) {
    cardOutcome = outcome;
  }

  return { gateway, preapprovals, invoices, payments, cardRequests, calls, put, pay, setCardOutcome };
}
