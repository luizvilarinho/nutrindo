import {
  BillingGatewayError,
  type BillingGateway,
  type CardInput,
  type MpCardDecline,
  type MpInvoice,
  type MpOrder,
  type MpPixOrder,
  type MpPreapproval,
} from "../billing/gateway";

export type FakePreapproval = MpPreapproval & { payerEmail: string; backUrl: string; cardToken: string | null };
export type FakeCardRequest = { payerEmail: string; card: CardInput; idempotencyKey: string };
type CardOutcome = { status: string; statusDetail: string; withoutOrder?: boolean };

/**
 * Mercado Pago falso, em memória e sem rede. `calls` registra cada chamada (ex.: "update:pre-1:150").
 * Token já usado ou começando com "invalido" é recusado com 400, como um cartão não aceito.
 */
export function createFakeBilling() {
  const preapprovals = new Map<string, FakePreapproval>();
  const invoices = new Map<string, MpInvoice>();
  const orders = new Map<string, MpOrder>();
  const byIdempotencyKey = new Map<string, MpOrder | MpCardDecline>();
  const cardRequests = new Map<string, FakeCardRequest>();
  const usedTokens = new Set<string>();
  const calls: string[] = [];
  let cardOutcome: CardOutcome = { status: "processed", statusDetail: "accredited" };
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
    async createCardOrder(input) {
      const repeated = byIdempotencyKey.get(input.idempotencyKey);
      if (repeated) return repeated;
      useToken(input.card.token);
      calls.push(`cardorder:${input.externalReference}:${input.amount}`);
      if (cardOutcome.withoutOrder) {
        // HTTP 402 sem a order na resposta.
        const decline: MpCardDecline = { id: null, status: "failed", statusDetail: cardOutcome.statusDetail };
        byIdempotencyKey.set(input.idempotencyKey, decline);
        return decline;
      }
      const order: MpOrder = {
        id: `ord-${input.externalReference.slice(0, 8)}-${++seq}`,
        status: cardOutcome.status,
        statusDetail: cardOutcome.statusDetail,
        method: input.card.paymentMethodId,
        externalReference: input.externalReference,
        amount: input.amount,
        currency: "BRL",
        dateApproved: cardOutcome.status === "processed" ? new Date() : null,
      };
      orders.set(order.id, order);
      byIdempotencyKey.set(input.idempotencyKey, order);
      cardRequests.set(order.id, { payerEmail: input.payerEmail, card: input.card, idempotencyKey: input.idempotencyKey });
      return order;
    },
    async createPixOrder(input) {
      const repeated = byIdempotencyKey.get(input.idempotencyKey);
      if (repeated) return repeated as MpPixOrder;
      calls.push(`pix:${input.externalReference}:${input.amount}`);
      const id = `ord-${input.externalReference.slice(0, 8)}-${++seq}`;
      const order: MpPixOrder = {
        id,
        status: "action_required",
        statusDetail: "waiting_transfer",
        method: "pix",
        externalReference: input.externalReference,
        amount: input.amount,
        currency: "BRL",
        dateApproved: null,
        qrCode: `pix-copia-e-cola-${id}`,
        qrCodeBase64: "cXItZmFrZQ==",
      };
      orders.set(id, order);
      byIdempotencyKey.set(input.idempotencyKey, order);
      return order;
    },
    async cancelOrder(id) {
      calls.push(`cancelorder:${id}`);
      const order = orders.get(id);
      if (!order) throw new BillingGatewayError(404, "Mercado Pago: order não encontrada");
      if (order.status === "processed") throw new BillingGatewayError(409, "Mercado Pago: order já paga");
      order.status = "canceled";
    },
    async getOrder(id) {
      calls.push(`order:${id}`);
      const order = orders.get(id);
      if (!order) throw new BillingGatewayError(404, "Mercado Pago: order não encontrada");
      return order;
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
   * Paga a troca com aquele `external_reference` (por padrão aprovada). Com uma order Pix aguardando, aprova
   * essa mesma; senão cria uma no valor da última order dela, em reais.
   */
  function pay(externalReference: string, patch: Partial<MpOrder> = {}): MpOrder {
    const mine = [...orders.values()].filter((o) => o.externalReference === externalReference);
    const waiting = mine.find((o) => o.status === "action_required");
    if (waiting) {
      Object.assign(waiting, { status: "processed", statusDetail: "accredited", dateApproved: new Date() }, patch);
      return waiting;
    }
    const order: MpOrder = {
      id: `ord-${externalReference.slice(0, 8)}-${++seq}`,
      status: "processed",
      statusDetail: "accredited",
      method: "visa",
      externalReference,
      amount: mine.at(-1)?.amount ?? null,
      currency: "BRL",
      dateApproved: new Date(),
      ...patch,
    };
    orders.set(order.id, order);
    return order;
  }

  /** Resultado da próxima order com cartão (padrão: aprovada). `withoutOrder`: recusa 402 sem a order na resposta. */
  function setCardOutcome(outcome: CardOutcome) {
    cardOutcome = outcome;
  }

  return { gateway, preapprovals, invoices, orders, cardRequests, calls, put, pay, setCardOutcome };
}
