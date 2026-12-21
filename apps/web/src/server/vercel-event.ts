import { track } from "@vercel/analytics/server";

/** Onde a Vercel guarda o contexto da requisição (URL, headers, `waitUntil`), lido pelo `track` do servidor. */
const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");

type RequestContext = { url?: string; waitUntil?: (promise: Promise<unknown>) => void };
type ContextHolder = { get?: () => RequestContext | undefined };
type GlobalWithContext = typeof globalThis & { [REQUEST_CONTEXT]?: ContextHolder };

/** Só o que pode ir para a Vercel: o user agent e o IP, como numa visita de página. */
export type ForwardedHeaders = { "user-agent"?: string; "x-forwarded-for"?: string };

/**
 * Envia um evento do servidor sem a URL da requisição. O `track` do `@vercel/analytics/server` manda como página
 * a URL do contexto da requisição, inteira (com a query string do tRPC em lote ou o `data.id` do webhook), e as
 * opções dele não mudam isso. Durante a chamada, o contexto vira um sintético com a página fixa `page` e só o
 * `waitUntil` do original; o `track` lê o contexto antes do primeiro `await`, e o original volta em seguida.
 * Se o contexto não puder ser trocado, nada é enviado (o erro sobe para quem chamou).
 */
export async function trackWithoutRequestUrl(
  page: string,
  name: string,
  props: Record<string, string>,
  headers: ForwardedHeaders,
): Promise<void> {
  const g = globalThis as GlobalWithContext;
  const hadContext = Object.prototype.hasOwnProperty.call(g, REQUEST_CONTEXT);
  const original = g[REQUEST_CONTEXT];
  const context = original?.get?.();
  const waitUntil = context?.waitUntil?.bind(context);
  const synthetic: ContextHolder = { get: () => ({ url: page, waitUntil }) };
  g[REQUEST_CONTEXT] = synthetic;
  if (g[REQUEST_CONTEXT] !== synthetic) throw new Error("Contexto da requisição não pôde ser trocado.");
  let sent: Promise<void>;
  try {
    sent = track(name, props, { headers });
  } finally {
    if (hadContext) g[REQUEST_CONTEXT] = original;
    else delete g[REQUEST_CONTEXT];
  }
  await sent;
}
