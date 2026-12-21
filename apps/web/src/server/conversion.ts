import "server-only";
import type { ConversionTracker } from "@nutrindo/api";
import { conversionPayload } from "@nutrindo/core";
import { siteUrl } from "@/lib/site";
import { trackWithoutRequestUrl } from "@/server/vercel-event";

/**
 * Eventos de conversão do servidor (Vercel Web Analytics), injetados na API. O único lugar do servidor que
 * envia evento. Só no deploy de produção (`VERCEL_ENV=production`): local e prévias não enviam nada (null).
 * Da requisição vão só o user agent e o IP, como numa visita de página; cookies, o resto dos headers e a URL
 * (com a query string), não: a página de todo evento do servidor é a raiz do site.
 */
export function serverConversionTracker(headers: Headers): ConversionTracker | null {
  if (process.env.VERCEL_ENV !== "production") return null;
  const forwarded = {
    "user-agent": headers.get("user-agent") ?? undefined,
    "x-forwarded-for": headers.get("x-forwarded-for") ?? undefined,
  };
  const page = new URL("/", siteUrl()).toString();
  return async (event) => {
    const payload = conversionPayload(event);
    if (payload) await trackWithoutRequestUrl(page, payload.name, payload.props, forwarded);
  };
}
