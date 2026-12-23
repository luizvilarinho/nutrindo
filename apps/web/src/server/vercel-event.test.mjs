// Roda com o executor de testes do Node (`pnpm --filter @nutrindo/web test`): confere o que de fato sairia
// para a Vercel.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { sendServerEvent } from "./vercel-event.ts";

const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");
const PAGE = "https://nutrindo.app.br/";
const HEADERS = { "user-agent": "Mozilla/5.0", "x-forwarded-for": "203.0.113.7" };
const PROPS = { faixa: "essencial", origem: "instagram" };

const realFetch = globalThis.fetch;
const realWarn = console.warn;
let sent;
let warnings;
let respond;

/** Contexto como o da Vercel em produção: não pode ser trocado. */
function setContext(context) {
  Object.defineProperty(globalThis, REQUEST_CONTEXT, { value: { get: () => context }, writable: false, configurable: true });
}

beforeEach(() => {
  process.env.VERCEL_URL = "nutrindo-teste.vercel.app";
  sent = [];
  warnings = [];
  respond = () => new Response("ok");
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return respond();
  };
  console.warn = (message) => warnings.push(message);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  delete process.env.VERCEL_URL;
  delete globalThis[REQUEST_CONTEXT];
});

test("com o contexto da Vercel, que não pode ser trocado: sai para o domínio público, só com a página fixa", async () => {
  for (const url of [
    "https://nutrindo.app.br/api/trpc/patients.get,subscription.get?batch=1&input=%7B%220%22%3A%7B%22id%22%3A%22paciente-1%22%7D%7D",
    "https://nutrindo.app.br/api/webhooks/mercado-pago?data.id=preapproval-123&type=subscription_preapproval",
  ]) {
    sent = [];
    const waited = [];
    setContext({ url, headers: { cookie: "sb-token=segredo", referer: url }, waitUntil: (p) => waited.push(p) });

    await sendServerEvent(PAGE, "assinatura_paga", PROPS, HEADERS);
    // O envio fica preso ao `waitUntil` da requisição.
    assert.equal(waited.length, 1);
    await Promise.all(waited);

    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, "https://nutrindo.app.br/_vercel/insights/event");
    assert.equal(sent[0].body.o, PAGE);
    assert.equal(sent[0].body.en, "assinatura_paga");
    assert.deepEqual(sent[0].body.ed, PROPS);
    assert.deepEqual(sent[0].headers, {
      "content-type": "application/json",
      "x-va-server": "1",
      "user-agent": HEADERS["user-agent"],
      "x-vercel-ip": HEADERS["x-forwarded-for"],
    });
    const raw = JSON.stringify(sent[0]);
    for (const leak of ["paciente-1", "batch", "preapproval-123", "segredo"]) assert.ok(!raw.includes(leak), `vazou ${leak}`);
    assert.deepEqual(warnings, []);
  }
});

test("sem contexto da Vercel: espera o envio, e header ausente não vai", async () => {
  await sendServerEvent(PAGE, "ativacao", { tipo: "plano", origem: "direto" }, {});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.o, PAGE);
  assert.deepEqual(sent[0].headers, { "content-type": "application/json", "x-va-server": "1" });
});

test("recusa ou falha de rede: não derruba a ação e deixa uma linha no log, sem dados", async () => {
  respond = () => new Response("Authentication Required", { status: 401 });
  await sendServerEvent(PAGE, "assinatura_paga", PROPS, HEADERS);
  respond = () => {
    throw new TypeError("fetch failed");
  };
  await sendServerEvent(PAGE, "assinatura_paga", PROPS, HEADERS);
  assert.deepEqual(warnings, ["Evento de conversão não enviado (resposta 401).", "Evento de conversão não enviado (fetch failed)."]);
});
