import { timingSafeEqual } from "node:crypto";
import { expireOverdueSubscriptions } from "@nutrindo/api";
import { getDb } from "@nutrindo/db";
import type { NextRequest } from "next/server";
import { getBillingGateway } from "@/server/mercado-pago";

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Cron diário da Vercel (`vercel.json`): cancela as assinaturas no 15º dia de atraso. */
export async function GET(request: NextRequest) {
  if (!authorized(request.headers.get("authorization"))) return Response.json({ ok: false }, { status: 401 });
  const gateway = getBillingGateway();
  if (!gateway) return Response.json({ ok: false }, { status: 503 });
  return Response.json(await expireOverdueSubscriptions(getDb(), gateway, new Date()));
}
