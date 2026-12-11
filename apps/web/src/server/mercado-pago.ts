import "server-only";
import { BillingGatewayError, type BillingGateway, type MpPayment, type MpPreapproval, type MpPreapprovalStatus } from "@nutrindo/api";
import { Invoice, MercadoPagoConfig, MercadoPagoError, Payment, PreApproval, Preference } from "mercadopago";

type PreApprovalResponse = Awaited<ReturnType<PreApproval["get"]>>;
type PaymentResponse = Pick<Awaited<ReturnType<Payment["get"]>>, "status" | "external_reference" | "transaction_amount" | "currency_id" | "date_approved"> & {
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
    externalReference: res.external_reference ?? null,
    amount: res.transaction_amount ?? null,
    currency: res.currency_id ?? null,
    dateApproved: toDate(res.date_approved),
  };
}

/** Instante no formato do Mercado Pago (`yyyy-MM-ddTHH:mm:ss.SSS-03:00`), no horário de Brasília. */
function mpDateTime(date: Date): string {
  return new Date(date.getTime() - 3 * 60 * 60 * 1000).toISOString().replace("Z", "-03:00");
}

/** Chama o Mercado Pago e troca qualquer falha por um erro sem o texto devolvido por ele (pode ter o e-mail). */
async function call<T>(operation: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof BillingGatewayError) throw e;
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
  const preference = new Preference(client);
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
            status: "pending",
            auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: input.amount, currency_id: "BRL" },
          },
        });
        if (!res.id || !res.init_point) throw new BillingGatewayError(null, "Mercado Pago: resposta de assinatura inesperada");
        return { id: res.id, initPoint: res.init_point };
      }),
    getPreapproval: (id) => call("consultar assinatura", async () => toPreapproval(await preapproval.get({ id }))),
    updateAmount: (id, amount) =>
      call("mudar valor", async () => {
        await preapproval.update({ id, body: { auto_recurring: { transaction_amount: amount, currency_id: "BRL" } } });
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
    createPreference: (input) =>
      call("criar cobrança", async () => {
        const res = await preference.create({
          body: {
            items: [{ id: input.externalReference, title: input.title, quantity: 1, unit_price: input.amount, currency_id: "BRL" }],
            external_reference: input.externalReference,
            back_urls: { success: input.backUrl, pending: input.backUrl, failure: input.backUrl },
            auto_return: "approved",
            // Cartão ou Pix: sem boleto nem lotérica, que levam dias.
            payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }] },
            expires: true,
            expiration_date_from: mpDateTime(new Date()),
            expiration_date_to: mpDateTime(input.expiresAt),
            // Validade do Pix: o mesmo fim, para não ser pago depois que a troca expira.
            date_of_expiration: mpDateTime(input.expiresAt),
          },
        });
        if (!res.id || !res.init_point) throw new BillingGatewayError(null, "Mercado Pago: resposta de cobrança inesperada");
        return { id: res.id, initPoint: res.init_point };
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
