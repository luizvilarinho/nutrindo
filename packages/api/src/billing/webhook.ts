import { createHmac, timingSafeEqual } from "node:crypto";
import type { Database } from "@nutrindo/db";
import type { ConversionTracker } from "../conversion";
import { BillingGatewayError, type BillingGateway } from "./gateway";
import { reconcileOrder } from "./plan-changes";
import { reconcileInvoice, reconcilePreapproval } from "./subscriptions";

/**
 * Confere o `x-signature` do Mercado Pago (`ts=<n>,v1=<hex>`): HMAC-SHA256, com a assinatura secreta,
 * do manifest `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` (par ausente fica de fora). O `data.id` entra em
 * minúsculas (o das orders é alfanumérico, ex.: `ORD01...`).
 * Sem janela de tempo: repetir uma notificação válida só dispara outra reconciliação, inofensiva.
 */
export function verifyMercadoPagoSignature(input: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
}): boolean {
  if (!input.xSignature) return false;
  const parts = new Map<string, string>();
  for (const pair of input.xSignature.split(",")) {
    const [key, value] = pair.split("=").map((s) => s.trim());
    if (key && value) parts.set(key, value);
  }
  const ts = parts.get("ts");
  const v1 = parts.get("v1");
  if (!ts || !v1) return false;
  let manifest = "";
  if (input.dataId) manifest += `id:${input.dataId.toLowerCase()};`;
  if (input.xRequestId) manifest += `request-id:${input.xRequestId};`;
  manifest += `ts:${ts};`;
  const expected = Buffer.from(createHmac("sha256", input.secret).update(manifest).digest("hex"));
  const received = Buffer.from(v1);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export type WebhookResponse = { status: 200 | 401 | 503 | 500; result: string };

/**
 * Notificação do Mercado Pago (assinaturas, faturas e a order da diferença da subida de faixa, tópico
 * `order`). É só um sinal: o estado vem sempre de uma consulta atual à API dele, então evento repetido ou
 * fora de ordem dá o mesmo resultado. Falha fechada sem configuração. O tópico `payment` é ignorado: a
 * order cobre o pagamento dela, e a mensalidade chega pela fatura. Os eventos de conversão (`conversions`) saem
 * só quando a reconciliação grava a transição, então a notificação repetida não dispara de novo.
 */
export async function handleMercadoPagoWebhook(input: {
  db: Database;
  gateway: BillingGateway | null;
  secret: string | undefined;
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  type: string | null;
  now: Date;
  conversions?: ConversionTracker | null;
}): Promise<WebhookResponse> {
  const { db, gateway, secret, dataId, type, now, conversions } = input;
  if (!secret || !gateway) return { status: 503, result: "unconfigured" };
  if (!dataId || !verifyMercadoPagoSignature({ ...input, secret })) return { status: 401, result: "invalid-signature" };
  try {
    if (type === "subscription_preapproval") return { status: 200, result: await reconcilePreapproval(db, gateway, dataId, now, conversions) };
    if (type === "subscription_authorized_payment") return { status: 200, result: await reconcileInvoice(db, gateway, dataId, now, conversions) };
    if (type === "order") return { status: 200, result: await reconcileOrder(db, gateway, dataId, now, conversions) };
    return { status: 200, result: "ignored" };
  } catch (e) {
    // Inexistente para esta conta do Mercado Pago: reenviar não muda nada.
    if (e instanceof BillingGatewayError && e.status === 404) return { status: 200, result: "unknown" };
    // 500 faz o Mercado Pago reenviar. No log, nada da notificação além do id da requisição e do tipo.
    const name = e instanceof Error ? e.name : "erro";
    const status = e instanceof BillingGatewayError ? ` ${e.status ?? "sem status"}` : "";
    console.error(`Webhook do Mercado Pago falhou (request-id ${input.xRequestId ?? "?"}, ${type ?? "?"}): ${name}${status}.`);
    return { status: 500, result: "error" };
  }
}
