"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tira da URL o que identifica alguém antes de ir para o Vercel Web Analytics: os tokens do convite e da cobrança,
 * os ids (paciente, plano, alimento) e a query string inteira (pode ter `code`, `next`, e-mail).
 * Assim as páginas também se agrupam por rota (`/pacientes/[id]`) no painel.
 */
function redact(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  const path = url.pathname
    .replace(/^\/convite\/[^/]+/, "/convite/[token]")
    .replace(/^\/pagar\/[^/]+/, "/pagar/[token]")
    .split("/")
    .map((segment) => (UUID.test(segment) ? "[id]" : segment))
    .join("/");
  return { ...event, url: `${url.origin}${path}` };
}

export function WebAnalytics() {
  return <Analytics beforeSend={redact} />;
}
