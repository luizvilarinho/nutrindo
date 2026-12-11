import "server-only";
import { BillingGatewayError, providerErrorLine, type BillingGateway, type MpPayment, type MpPreapproval, type MpPreapprovalStatus } from "@nutrindo/api";
import { Invoice, MercadoPagoConfig, MercadoPagoError, Payment, PreApproval } from "mercadopago";

type PreApprovalResponse = Awaited<ReturnType<PreApproval["get"]>>;
type PaymentResponse = Pick<
  Awaited<ReturnType<Payment["get"]>>,
  "status" | "status_detail" | "payment_method_id" | "external_reference" | "transaction_amount" | "currency_id" | "date_approved"
> & {
  id?: string | number;
};

let gateway: BillingGateway | null | undefined;

const STATUSES: Record<string, MpPreapprovalStatus> = {
  pending: "pending",
  authorized: "authorized",
  paused: "paused",
  canceled: "canceled",
  cancelled: "canceled",
};

function toDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toPreapproval(res: PreApprovalResponse): MpPreapproval {
  const status = STATUSES[res.status ?? ""];
  if (!res.id || !status) throw new BillingGatewayError(null, "Mercado Pago: resposta de assinatura inesperada");
  return {
    id: res.id,
    status,
    externalReference: res.external_reference ?? null,
    nextPaymentDate: toDate(res.next_payment_date),
    amount: res.auto_recurring?.transaction_amount ?? null,
    chargedQuantity: res.summarized?.charged_quantity ?? 0,
    lastChargedDate: toDate(res.summarized?.last_charged_date ?? undefined),
  };
}

function toPayment(res: PaymentResponse): MpPayment {
  if (res.id === undefined || !res.status) throw new BillingGatewayError(null, "Mercado Pago: resposta de pagamento inesperada");
  return {
    id: String(res.id),
    status: res.status,
    statusDetail: res.status_detail ?? null,
    method: res.payment_method_id ?? null,
    externalReference: res.external_reference ?? null,
    amount: res.transaction_amount ?? null,
    currency: res.currency_id ?? null,
    dateApproved: toDate(res.date_approved),
  };
}

/** Instante no formato do Mercado Pago (`yyyy-MM-ddTHH:mm:ss.SSS-03:00`), no horário de Brasília (validade do Pix). */
function mpDateTime(date: Date): string {
  return new Date(date.getTime() - 3 * 60 * 60 * 1000).toISOString().replace("Z", "-03:00");
}

/**
 * Chama o Mercado Pago e troca qualquer falha por um erro sem o texto devolvido por ele (pode ter o e-mail).
 * O motivo vai só para o log do servidor, mascarado: status, códigos e mensagem, nunca a requisição.
 */
async function call<T>(operation: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof BillingGatewayError) throw e;
    console.error(
      e instanceof MercadoPagoError
        ? providerErrorLine(operation, { name: e.name, status: e.status, message: e.message, causes: e.causes })
        : `Mercado Pago: ${operation} falhou (${e instanceof Error ? e.name : "erro"}).`,
    );
    const status = e instanceof MercadoPagoError && e.status > 0 ? e.status : null;
    throw new BillingGatewayError(status, `Mercado Pago: ${operation} falhou`);
  }
}

/** Mercado Pago Assinaturas (`MP_ACCESS_TOKEN`, só no servidor). Sem o token, null: pagamento indisponível. */
export function getBillingGateway(): BillingGateway | null {
  if (gateway !== undefined) return gateway;
  const accessToken = process.env.MP_ACCESS_TOKEN?.trim();
  if (!accessToken) return (gateway = null);
  // Poucas retentativas: as chamadas acontecem com o nutricionista travado no banco.
  const client = new MercadoPagoConfig({ accessToken, options: { timeout: 8000, maxRetries: 1 } });
  const preapproval = new PreApproval(client);
  const invoice = new Invoice(client);
  const payment = new Payment(client);
  gateway = {
    createPreapproval: (input) =>
      call("criar assinatura", async () => {
        const res = await preapproval.create({
          body: {
            reason: input.reason,
            external_reference: input.externalReference,
            payer_email: input.payerEmail,
            back_url: input.backUrl,
            card_token_id: input.cardToken,
            status: "authorized",
            auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: input.amount, currency_id: "BRL" },
          },
        });
        const status = STATUSES[res.status ?? ""];
        if (!res.id || !status) throw new BillingGatewayError(null, "Mercado Pago: resposta de assinatura inesperada");
        return { id: res.id, status };
      }),
    getPreapproval: (id) => call("consultar assinatura", async () => toPreapproval(await preapproval.get({ id }))),
    updateAmount: (id, amount) =>
      call("mudar valor", async () => {
        await preapproval.update({ id, body: { auto_recurring: { transaction_amount: amount, currency_id: "BRL" } } });
      }),
    updateCard: (id, cardToken) =>
      call("trocar cartão", async () => {
        await preapproval.update({ id, body: { card_token_id: cardToken } });
      }),
    cancelPreapproval: (id) =>
      call("cancelar assinatura", async () => {
        await preapproval.update({ id, body: { status: "canceled" } });
      }),
    getInvoice: (id) =>
      call("consultar fatura", async () => {
        const res = await invoice.get({ id });
        if (!res.id || !res.preapproval_id) throw new BillingGatewayError(null, "Mercado Pago: resposta de fatura inesperada");
        return {
          id: String(res.id),
          preapprovalId: res.preapproval_id,
          paymentStatus: res.payment?.status ?? null,
          debitDate: toDate(res.debit_date ?? res.date_created),
        };
      }),
    // Sem three_d_secure_mode (padrão: sem desafio do banco) e sem notification_url (vale o webhook do painel).
    createCardPayment: (input) =>
      call("cobrar cartão", async () => {
        const res = await payment.create({
          body: {
            transaction_amount: input.amount,
            token: input.card.token,
            description: input.description,
            installments: 1,
            payment_method_id: input.card.paymentMethodId,
            issuer_id: input.card.issuerId ? Number(input.card.issuerId) : undefined,
            external_reference: input.externalReference,
            payer: { email: input.payerEmail, identification: input.card.identification },
          },
          requestOptions: { idempotencyKey: input.idempotencyKey },
        });
        return toPayment(res);
      }),
    createPixPayment: (input) =>
      call("gerar Pix", async () => {
        const res = await payment.create({
          body: {
            transaction_amount: input.amount,
            description: input.description,
            payment_method_id: "pix",
            external_reference: input.externalReference,
            date_of_expiration: mpDateTime(input.expiresAt),
            payer: { email: input.payerEmail },
          },
          requestOptions: { idempotencyKey: input.idempotencyKey },
        });
        const qrCode = res.point_of_interaction?.transaction_data?.qr_code;
        const qrCodeBase64 = res.point_of_interaction?.transaction_data?.qr_code_base64;
        if (!qrCode || !qrCodeBase64) throw new BillingGatewayError(null, "Mercado Pago: resposta de Pix inesperada");
        return { ...toPayment(res), qrCode, qrCodeBase64 };
      }),
    cancelPayment: (id) =>
      call("cancelar pagamento", async () => {
        await payment.cancel({ id });
      }),
    getPayment: (id) => call("consultar pagamento", async () => toPayment(await payment.get({ id }))),
    searchPayments: (externalReference) =>
      call("buscar pagamentos", async () => {
        const res = await payment.search({ options: { external_reference: externalReference } });
        return (res.results ?? []).map(toPayment);
      }),
  };
  return gateway;
}
