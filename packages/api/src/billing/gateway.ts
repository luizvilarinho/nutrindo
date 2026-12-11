/**
 * Mercado Pago (assinaturas e pagamentos avulsos), do jeito que a API precisa. Quem monta o contexto escolhe
 * a implementação (o SDK no web, um falso nos testes). O cartão chega só como token, gerado na tela pelo
 * formulário seguro do Mercado Pago.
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

/** Pagamento avulso (`/v1/payments`), usado na diferença da subida de faixa (cartão ou Pix). */
export type MpPayment = {
  id: string;
  /** `approved`, `pending`, `in_process`, `rejected`… */
  status: string;
  /** `status_detail` (ex.: `cc_rejected_insufficient_amount`). Nunca vai para a tela como está. */
  statusDetail: string | null;
  /** `payment_method_id` (`pix`, `visa`, `master`…). */
  method: string | null;
  externalReference: string | null;
  amount: number | null;
  currency: string | null;
  dateApproved: Date | null;
};

/** Pix gerado: o copia e cola e a imagem do QR Code (PNG em base64). */
export type MpPixPayment = MpPayment & { qrCode: string; qrCodeBase64: string };

/** Cartão informado na tela: o token de uso único e os dados que o formulário devolve. Nunca o número. */
export type CardInput = {
  token: string;
  paymentMethodId: string;
  issuerId: string | null;
  identification: { type: "CPF" | "CNPJ"; number: string };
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
  /** Assinatura mensal já autorizada no cartão do token. */
  createPreapproval(input: {
    reason: string;
    externalReference: string;
    payerEmail: string;
    amount: number;
    backUrl: string;
    cardToken: string;
  }): Promise<{ id: string; status: MpPreapprovalStatus }>;
  getPreapproval(id: string): Promise<MpPreapproval>;
  updateAmount(id: string, amount: number): Promise<void>;
  /** Troca o cartão da assinatura. */
  updateCard(id: string, cardToken: string): Promise<void>;
  cancelPreapproval(id: string): Promise<void>;
  getInvoice(id: string): Promise<MpInvoice>;
  /** Pagamento avulso no cartão, em 1 parcela e sem desafio do banco (3DS). Recusado volta com `status: "rejected"`. */
  createCardPayment(input: {
    description: string;
    externalReference: string;
    amount: number;
    payerEmail: string;
    card: CardInput;
    idempotencyKey: string;
  }): Promise<MpPayment>;
  /** Pix que vence em `expiresAt` (mínimo de 30 minutos no Mercado Pago). */
  createPixPayment(input: {
    description: string;
    externalReference: string;
    amount: number;
    payerEmail: string;
    expiresAt: Date;
    idempotencyKey: string;
  }): Promise<MpPixPayment>;
  /** Cancela um pagamento ainda não aprovado (Pix pendente substituído). */
  cancelPayment(id: string): Promise<void>;
  getPayment(id: string): Promise<MpPayment>;
  /** Pagamentos com aquele `external_reference`. */
  searchPayments(externalReference: string): Promise<MpPayment[]>;
};
