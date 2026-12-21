"use client";

import { conversionPayload, type ClientConversionEvent } from "@nutrindo/core";
import { track } from "@vercel/analytics";

/**
 * Eventos de conversão do navegador (Vercel Web Analytics). O único lugar do navegador que chama `track`: a
 * lista fechada e a conferência das propriedades ficam no `@nutrindo/core`. Adblock, rede ou erro do script
 * nunca quebram a tela. No `next dev` o script só registra no console; no build local não há script da Vercel
 * (nada sai), e as prévias ficam separadas da produção no painel (filtro de ambiente).
 */
export function trackConversion(event: ClientConversionEvent): void {
  try {
    const payload = conversionPayload(event);
    if (payload) track(payload.name, payload.props);
  } catch {
    // o evento se perde, a ação segue
  }
}
