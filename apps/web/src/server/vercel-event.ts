/** Onde a Vercel guarda o contexto da requisição. Só é lido, pelo `waitUntil`: em produção não dá para trocá-lo. */
const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");

type RequestContext = { waitUntil?: (promise: Promise<unknown>) => void };
type GlobalWithContext = typeof globalThis & { [REQUEST_CONTEXT]?: { get?: () => RequestContext | undefined } };

const EVENT_PATH = "/_vercel/insights/event";
const TIMEOUT_MS = 5000;

/** Só o que pode ir para a Vercel: o user agent e o IP, como numa visita de página. */
export type ForwardedHeaders = { "user-agent"?: string; "x-forwarded-for"?: string };

/**
 * Envia um evento do servidor para o Vercel Web Analytics, no mesmo formato do `track` do
 * `@vercel/analytics/server`. Ele não é usado porque:
 * - manda para a `VERCEL_URL`, o endereço do deploy, que a Deployment Protection recusa (401) sem avisar. Aqui
 *   vai para o domínio de `page`, que é público;
 * - manda como página a URL da requisição, inteira (com a query string do tRPC em lote ou o `data.id` do
 *   webhook). Aqui a página é sempre a fixa `page`.
 * Não rejeita: recusa ou falha de rede vira uma linha no log, sem dados. Na Vercel, o envio segue depois da
 * resposta (`waitUntil`); sem ele, quem chama espera.
 */
export async function sendServerEvent(
  page: string,
  name: string,
  props: Record<string, string>,
  headers: ForwardedHeaders,
): Promise<void> {
  const sent = post(page, name, props, headers).catch((e: unknown) => {
    console.warn(`Evento de conversão não enviado (${e instanceof Error ? e.message : "erro"}).`);
  });
  const context = (globalThis as GlobalWithContext)[REQUEST_CONTEXT]?.get?.();
  if (context?.waitUntil) context.waitUntil(sent);
  else await sent;
}

async function post(page: string, name: string, props: Record<string, string>, forwarded: ForwardedHeaders): Promise<void> {
  const headers: Record<string, string> = { "content-type": "application/json", "x-va-server": "1" };
  if (forwarded["user-agent"]) headers["user-agent"] = forwarded["user-agent"];
  if (forwarded["x-forwarded-for"]) headers["x-vercel-ip"] = forwarded["x-forwarded-for"];
  const response = await fetch(new URL(EVENT_PATH, page).toString(), {
    method: "POST",
    headers,
    body: JSON.stringify({ o: page, ts: Date.now(), sdkn: "@vercel/analytics/server", sdkv: "2.0.1", r: "", en: name, ed: props }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`resposta ${response.status}`);
}
