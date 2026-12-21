import { handleMercadoPagoWebhook } from "@nutrindo/api";
import { getDb } from "@nutrindo/db";
import type { NextRequest } from "next/server";
import { serverConversionTracker } from "@/server/conversion";
import { getBillingGateway } from "@/server/mercado-pago";

/**
 * Notificações do Mercado Pago (Planos e assinaturas, e Order para a diferença da subida de faixa).
 * A regra fica no `packages/api`: confere o `x-signature` e reconcilia consultando o Mercado Pago.
 * Fora do proxy (o matcher exclui `api/`).
 */
export async function POST(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  let body: { type?: unknown; data?: { id?: unknown } } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // corpo vazio ou inválido: vale o que veio na query
  }
  const bodyId = body.data?.id;
  const dataId = params.get("data.id") ?? (typeof bodyId === "string" || typeof bodyId === "number" ? String(bodyId) : null);
  const type = (typeof body.type === "string" ? body.type : null) ?? params.get("type") ?? params.get("topic");

  const { status } = await handleMercadoPagoWebhook({
    db: getDb(),
    gateway: getBillingGateway(),
    secret: process.env.MP_WEBHOOK_SECRET,
    xSignature: request.headers.get("x-signature"),
    xRequestId: request.headers.get("x-request-id"),
    dataId,
    type,
    now: new Date(),
    conversions: serverConversionTracker(request.headers),
  });
  return Response.json({ ok: status === 200 }, { status });
}
