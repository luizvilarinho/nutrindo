import { BillingGatewayError, type MpCardDecline, type MpOrder } from "./gateway";

// Leitura da resposta da API de Orders do Mercado Pago (diferença da subida de faixa), sem rede. O adaptador
// do SDK (`apps/web/src/server/mercado-pago.ts`) passa a resposta para cá.

/** O que o Nutrindo lê de uma order (a resposta do SDK tem esses campos, entre outros). */
export type OrderBody = {
  id?: string;
  status?: string;
  status_detail?: string;
  external_reference?: string;
  total_amount?: string;
  currency?: string;
  country_code?: string;
  last_updated_date?: string;
  transactions?: { payments?: { status_detail?: string; payment_method?: { id?: string } }[] };
};

function toDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toOrder(res: OrderBody): MpOrder {
  if (!res.id || !res.status) throw new BillingGatewayError(null, "Mercado Pago: resposta de order inesperada");
  const payment = res.transactions?.payments?.[0];
  const amount = res.total_amount === undefined ? NaN : Number(res.total_amount);
  return {
    id: res.id,
    status: res.status,
    statusDetail: payment?.status_detail ?? res.status_detail ?? null,
    method: payment?.payment_method?.id ?? null,
    externalReference: res.external_reference ?? null,
    amount: Number.isFinite(amount) ? amount : null,
    // A order não traz a moeda: a de uma order online é a do país da conta.
    currency: res.currency ?? (res.country_code === "BRA" ? "BRL" : null),
    dateApproved: res.status === "processed" ? toDate(res.last_updated_date) : null,
  };
}

/** Validade do Pix em duração ISO 8601 (`PT60M`), contada de `now` até `expiresAt`. */
export function pixDuration(expiresAt: Date, now: Date): string {
  return `PT${Math.floor((expiresAt.getTime() - now.getTime()) / 60_000)}M`;
}

/**
 * Cartão recusado: a API de Orders responde 402 e o SDK só guarda o corpo serializado na mensagem do erro.
 * Com a order no corpo (`data`), devolve ela; senão, só a recusa.
 */
export function declinedCard(message: string): MpOrder | MpCardDecline {
  try {
    const data = (JSON.parse(message) as { data?: OrderBody } | null)?.data;
    if (data) return { ...toOrder(data), status: "failed" };
  } catch {
    // mensagem que não é o corpo, ou corpo sem a order
  }
  return { id: null, status: "failed", statusDetail: null };
}
