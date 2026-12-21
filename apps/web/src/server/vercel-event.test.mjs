// Roda com o executor de testes do Node (`pnpm --filter @nutrindo/web test`), contra o `@vercel/analytics`
// instalado: confere o que de fato sairia para a Vercel.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { trackWithoutRequestUrl } from "./vercel-event.ts";

const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");
const PAGE = "https://nutrindo.app.br/";
const HEADERS = { "user-agent": "Mozilla/5.0", "x-forwarded-for": "203.0.113.7" };
const PROPS = { faixa: "essencial", origem: "instagram" };

const realFetch = globalThis.fetch;
let sent;

beforeEach(() => {
  process.env.VERCEL_URL = "nutrindo-teste.vercel.app";
  sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return new Response("ok");
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.VERCEL_URL;
  delete globalThis[REQUEST_CONTEXT];
});

test("a página do evento é a fixa: a URL da requisição (query do tRPC em lote, data.id do webhook) não sai", async () => {
  for (const url of [
    "https://nutrindo.app.br/api/trpc/patients.get,subscription.get?batch=1&input=%7B%220%22%3A%7B%22id%22%3A%22paciente-1%22%7D%7D",
    "https://nutrindo.app.br/api/webhooks/mercado-pago?data.id=preapproval-123&type=subscription_preapproval",
  ]) {
    sent = [];
    const waited = [];
    const original = { get: () => ({ url, headers: { cookie: "sb-token=segredo", referer: url }, waitUntil: (p) => waited.push(p) }) };
    globalThis[REQUEST_CONTEXT] = original;

    await trackWithoutRequestUrl(PAGE, "assinatura_paga", PROPS, HEADERS);
    await Promise.all(waited);

    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, "https://nutrindo-teste.vercel.app/_vercel/insights/event");
    assert.equal(sent[0].body.o, PAGE);
    assert.equal(sent[0].body.en, "assinatura_paga");
    assert.deepEqual(sent[0].body.ed, PROPS);
    assert.equal(sent[0].headers.cookie, undefined);
    assert.equal(sent[0].headers["x-vercel-ip"], HEADERS["x-forwarded-for"]);
    const raw = JSON.stringify(sent[0]);
    for (const leak of ["paciente-1", "batch", "preapproval-123", "segredo"]) assert.ok(!raw.includes(leak), `vazou ${leak}`);
    // O envio continua preso ao `waitUntil` da requisição real, e o contexto original volta.
    assert.equal(waited.length, 1);
    assert.equal(globalThis[REQUEST_CONTEXT], original);
  }
});

test("sem contexto da Vercel: mesma página fixa, e nenhum contexto fica para trás", async () => {
  await trackWithoutRequestUrl(PAGE, "ativacao", { tipo: "plano", origem: "direto" }, HEADERS);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.o, PAGE);
  assert.equal(Object.prototype.hasOwnProperty.call(globalThis, REQUEST_CONTEXT), false);
});

test("contexto que não pode ser trocado: nada é enviado", async () => {
  const url = "https://nutrindo.app.br/api/webhooks/mercado-pago?data.id=preapproval-123";
  Object.defineProperty(globalThis, REQUEST_CONTEXT, { value: { get: () => ({ url }) }, writable: false, configurable: true });
  await assert.rejects(trackWithoutRequestUrl(PAGE, "faixa_alterada", { faixa: "essencial" }, HEADERS));
  assert.equal(sent.length, 0);
});
