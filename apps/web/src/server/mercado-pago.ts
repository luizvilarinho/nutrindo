import "server-only";
import {
  BillingGatewayError,
  declinedCard,
  pixDuration,
  providerErrorLine,
  toOrder,
  type BillingGateway,
  type MpPreapproval,
  type MpPreapprovalStatus,
} from "@nutrindo/api";
import { Invoice, MercadoPagoConfig, MercadoPagoError, MPPaymentError, Order, PreApproval } from "mercadopago";

type PreApprovalResponse = Awaited<ReturnType<PreApproval["get"]>>;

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

/** Valor no formato da API de Orders: texto com 2 casas. */
function orderAmount(amount: number): string {
  return amount.toFixed(2);
}

/** Texto curto na fatura do cartão (`statement_descriptor` do pagamento da order). */
const STATEMENT_DESCRIPTOR = "NUTRINDO";

/** Item único da order, com o texto do Nutrindo: sem item, o Mercado Pago mostrava "Venda de produtos". */
function orderItems(description: string, amount: number) {
  return [{ title: description, unit_price: orderAmount(amount), quantity: 1 }];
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

/** Mercado Pago, assinaturas e orders (`MP_ACCESS_TOKEN`, só no servidor). Sem o token, null: pagamento indisponível. */
export function getBillingGateway(): BillingGateway | null {
  if (gateway !== undefined) return gateway;
  const accessToken = process.env.MP_ACCESS_TOKEN?.trim();
  if (!accessToken) return (gateway = null);
  // Poucas retentativas: as chamadas acontecem com o nutricionista travado no banco.
  const client = new MercadoPagoConfig({ accessToken, options: { timeout: 8000, maxRetries: 1 } });
  const preapproval = new PreApproval(client);
  const invoice = new Invoice(client);
  const order = new Order(client);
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
        // Na escrita o Mercado Pago só aceita a grafia `cancelled` (com `canceled` responde 400).
        await preapproval.update({ id, body: { status: "cancelled" } });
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
    // Sem transaction_security (padrão: sem desafio do banco) e sem callback_url (vale o webhook do painel).
    // capture_mode automatic: aprovada ou recusada na resposta, sem estado intermediário.
    createCardOrder: (input) =>
      call("cobrar cartão", async () => {
        try {
          const res = await order.create({
            body: {
              type: "online",
              processing_mode: "automatic",
              capture_mode: "automatic",
              total_amount: orderAmount(input.amount),
              external_reference: input.externalReference,
              description: input.description,
              items: orderItems(input.description, input.amount),
              payer: { email: input.payerEmail, identification: input.card.identification },
              transactions: {
                payments: [
                  {
                    amount: orderAmount(input.amount),
                    payment_method: {
                      id: input.card.paymentMethodId,
                      type: "credit_card",
                      token: input.card.token,
                      installments: 1,
                      statement_descriptor: STATEMENT_DESCRIPTOR,
                    },
                  },
                ],
              },
            },
            requestOptions: { idempotencyKey: input.idempotencyKey },
          });
          return toOrder(res);
        } catch (e) {
          if (!(e instanceof MPPaymentError)) throw e;
          const declined = declinedCard(e.message);
          // Só o código do motivo (sem dado pessoal). Sem ele, a linha mascarada do erro.
          const reason = declined.statusDetail && /^[a-z0-9_]{1,60}$/i.test(declined.statusDetail) ? declined.statusDetail : null;
          console.warn(
            reason
              ? `Mercado Pago: cobrar cartão recusado (${reason}).`
              : providerErrorLine("cobrar cartão (recusado)", { name: e.name, status: e.status, message: e.message, causes: e.causes }),
          );
          return declined;
        }
      }),
    createPixOrder: (input) =>
      call("gerar Pix", async () => {
        const res = await order.create({
          body: {
            type: "online",
            processing_mode: "automatic",
            total_amount: orderAmount(input.amount),
            external_reference: input.externalReference,
            description: input.description,
            items: orderItems(input.description, input.amount),
            payer: { email: input.payerEmail },
            transactions: {
              payments: [
                {
                  amount: orderAmount(input.amount),
                  payment_method: { id: "pix", type: "bank_transfer" },
                  expiration_time: pixDuration(input.expiresAt, new Date()),
                },
              ],
            },
          },
          requestOptions: { idempotencyKey: input.idempotencyKey },
        });
        const method = res.transactions?.payments?.[0]?.payment_method;
        if (!method?.qr_code || !method.qr_code_base64) throw new BillingGatewayError(null, "Mercado Pago: resposta de Pix inesperada");
        return { ...toOrder(res), qrCode: method.qr_code, qrCodeBase64: method.qr_code_base64 };
      }),
    cancelOrder: (id) =>
      call("cancelar order", async () => {
        await order.cancel({ id });
      }),
    getOrder: (id) => call("consultar order", async () => toOrder(await order.get({ id }))),
  };
  return gateway;
}
