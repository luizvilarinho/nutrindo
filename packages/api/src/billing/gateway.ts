/**
 * Mercado Pago (assinaturas e orders avulsas), do jeito que a API precisa. Quem monta o contexto escolhe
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

/**
 * Order (`/v1/orders`) com um pagamento, usada na diferença da subida de faixa (cartão ou Pix).
 * `status` é o da order: `processed` (aprovada), `action_required` (Pix aguardando), `processing` (em análise),
 * `failed` (recusada), `canceled` (cancelada ou expirada), `created`, `refunded`…
 */
export type MpOrder = {
  id: string;
  status: string;
  /** `status_detail` do pagamento da order (ex.: `accredited`, `waiting_transfer`, `rejected_by_issuer`). Nunca vai para a tela como está. */
  statusDetail: string | null;
  /** `payment_method.id` do pagamento (`pix`, `visa`, `master`…). */
  method: string | null;
  externalReference: string | null;
  /** `total_amount`, em reais. */
  amount: number | null;
  /** A API de Orders não devolve a moeda: vem do país da order (`BRA` = `BRL`). */
  currency: string | null;
  /** A API de Orders não devolve a data de aprovação: é o `last_updated_date` da order processada. */
  dateApproved: Date | null;
};

/** Cartão recusado (HTTP 402) sem a order na resposta: só o motivo, se o Mercado Pago mandar. */
export type MpCardDecline = { id: null; status: "failed"; statusDetail: string | null };

/** Pix gerado: o copia e cola e a imagem do QR Code (PNG em base64). */
export type MpPixOrder = MpOrder & { qrCode: string; qrCodeBase64: string };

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
  /** Order no cartão, em 1 parcela e sem desafio do banco (3DS). Recusada volta com `status: "failed"`. */
  createCardOrder(input: {
    description: string;
    externalReference: string;
    amount: number;
    payerEmail: string;
    card: CardInput;
    idempotencyKey: string;
  }): Promise<MpOrder | MpCardDecline>;
  /** Order Pix que vence em `expiresAt` (mínimo de 30 minutos no Mercado Pago). */
  createPixOrder(input: {
    description: string;
    externalReference: string;
    amount: number;
    payerEmail: string;
    expiresAt: Date;
    idempotencyKey: string;
  }): Promise<MpPixOrder>;
  /** Cancela uma order ainda não paga (Pix pendente substituído). */
  cancelOrder(id: string): Promise<void>;
  getOrder(id: string): Promise<MpOrder>;
};
