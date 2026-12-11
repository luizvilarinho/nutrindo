/**
 * Mercado Pago Assinaturas, do jeito que a API precisa. Quem monta o contexto escolhe a implementação
 * (o SDK no web, um falso nos testes).
 */

/** `cancelled` (grafia antiga) chega aqui já como `canceled`. */
export type MpPreapprovalStatus = "pending" | "authorized" | "paused" | "canceled";

export type MpPreapproval = {
  id: string;
  status: MpPreapprovalStatus;
  externalReference: string | null;
  nextPaymentDate: Date | null;
  amount: number | null;
  /** summarized.charged_quantity (0 se ausente). */
  chargedQuantity: number;
  /** summarized.last_charged_date: última cobrança aprovada. */
  lastChargedDate: Date | null;
};

/**
 * Fatura (`/authorized_payments`). `paymentStatus` é o `payment.status` (`approved`, `rejected`…).
 * `debitDate`: data da cobrança (`debit_date`, ou `date_created` na falta dela).
 */
export type MpInvoice = { id: string; preapprovalId: string; paymentStatus: string | null; debitDate: Date | null };

/** Pagamento avulso (`/v1/payments`), usado na diferença da subida de faixa. */
export type MpPayment = {
  id: string;
  /** `approved`, `pending`, `in_process`, `rejected`… */
  status: string;
  externalReference: string | null;
  amount: number | null;
  currency: string | null;
  dateApproved: Date | null;
};

/** Falha ao falar com o Mercado Pago. A mensagem nunca traz o texto devolvido por ele (pode ter o e-mail). */
export class BillingGatewayError extends Error {
  override name = "BillingGatewayError";
  constructor(
    readonly status: number | null,
    message: string,
  ) {
    super(message);
  }
}

export type BillingGateway = {
  createPreapproval(input: {
    reason: string;
    externalReference: string;
    payerEmail: string;
    amount: number;
    backUrl: string;
  }): Promise<{ id: string; initPoint: string }>;
  getPreapproval(id: string): Promise<MpPreapproval>;
  updateAmount(id: string, amount: number): Promise<void>;
  cancelPreapproval(id: string): Promise<void>;
  getInvoice(id: string): Promise<MpInvoice>;
  /** Preferência do Checkout Pro para um pagamento avulso (cartão ou Pix), que expira em `expiresAt`. */
  createPreference(input: {
    title: string;
    externalReference: string;
    amount: number;
    backUrl: string;
    expiresAt: Date;
  }): Promise<{ id: string; initPoint: string }>;
  getPayment(id: string): Promise<MpPayment>;
  /** Pagamentos com aquele `external_reference`. */
  searchPayments(externalReference: string): Promise<MpPayment[]>;
};
