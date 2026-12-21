import "server-only";
import type { TRPCContext } from "@nutrindo/api";
import { getDb } from "@nutrindo/db";
import { createClient } from "@/lib/supabase/server";
import { serverConversionTracker } from "@/server/conversion";
import { getEmailSender } from "@/server/email";
import { getBillingGateway } from "@/server/mercado-pago";

/** Host local (sem `APP_URL`, os links de convite usam a origem da própria requisição). */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Origem do app para links enviados por e-mail: `APP_URL`; sem ele, só no ambiente local, a origem
 * da requisição. Fora do local, sem `APP_URL`, fica vazio (o cabeçalho Host não é confiável).
 */
function appUrlFrom(headers: Headers): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const host = headers.get("host") ?? "";
  return LOCAL_HOST.test(host) ? `http://${host}` : "";
}

/** E-mail de usuário de teste do Mercado Pago (o único que `MP_TEST_PAYER_EMAIL` aceita). */
const TEST_USER_EMAIL = /^test_user_[^@\s]+@testuser\.com$/i;

let testPayerWarned = false;

/**
 * `MP_TEST_PAYER_EMAIL`: só um e-mail de usuário de teste substitui o pagador; outro valor é ignorado. Em
 * qualquer caso, um aviso no log (uma vez por instância), para a variável não ficar esquecida com as credenciais reais.
 */
function testPayerEmail(): string | null {
  const value = process.env.MP_TEST_PAYER_EMAIL?.trim().toLowerCase();
  if (!value) return null;
  const accepted = TEST_USER_EMAIL.test(value);
  if (!testPayerWarned) {
    testPayerWarned = true;
    console.warn(
      accepted
        ? "MP_TEST_PAYER_EMAIL ativa: o Mercado Pago recebe o comprador de teste como pagador. Apague a variável antes das credenciais reais."
        : "MP_TEST_PAYER_EMAIL ignorada: não é um e-mail de usuário de teste do Mercado Pago (test_user_...@testuser.com).",
    );
  }
  return accepted ? value : null;
}

/**
 * Quando esta sessão entrou. A claim `amr` do token guarda a hora de cada método de entrada e não
 * muda ao renovar o token (ao contrário de `last_sign_in_at`, que vale para a conta toda).
 */
function sessionSignedInAt(accessToken: string): Date | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { amr?: unknown };
    const times = (Array.isArray(payload.amr) ? payload.amr : []).flatMap((entry: { timestamp?: unknown }) =>
      typeof entry?.timestamp === "number" ? [entry.timestamp] : [],
    );
    return times.length ? new Date(Math.max(...times) * 1000) : null;
  } catch {
    return null;
  }
}

/**
 * Identifica o usuário de duas formas:
 * - Header `Authorization: Bearer <jwt>`: usado pelo app mobile no futuro.
 * - Cookies da sessão: usado pelo web.
 */
export async function createContext(headers: Headers): Promise<TRPCContext> {
  const supabase = await createClient();
  const bearer = headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];

  // O token é conferido no Auth (`getUser`) antes de qualquer leitura das claims dele.
  const token = bearer ?? (await supabase.auth.getSession()).data.session?.access_token ?? null;
  const user = token ? (await supabase.auth.getUser(token)).data.user : null;

  return {
    db: getDb(),
    user: user
      ? {
          id: user.id,
          email: (user.email ?? "").toLowerCase(),
          sessionSignedInAt: token ? sessionSignedInAt(token) : null,
          // O link de acesso só entra em contas que já existem (criadas com senha), então o provedor "email"
          // indica senha; `password_set` cobre quem entrou pelo Google e depois criou uma senha.
          hasPassword:
            ((user.app_metadata.providers as string[] | undefined)?.includes("email") ?? false) || user.user_metadata?.password_set === true,
        }
      : null,
    appUrl: appUrlFrom(headers),
    email: getEmailSender(),
    billing: getBillingGateway(),
    testPayerEmail: testPayerEmail(),
    conversions: serverConversionTracker(headers),
  };
}
