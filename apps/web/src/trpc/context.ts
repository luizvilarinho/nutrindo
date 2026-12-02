import "server-only";
import type { TRPCContext } from "@nutrindo/api";
import { getDb } from "@nutrindo/db";
import { createClient } from "@/lib/supabase/server";
import { getEmailSender } from "@/server/email";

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

/**
 * Identifica o usuário de duas formas:
 * - Header `Authorization: Bearer <jwt>`: usado pelo app mobile no futuro.
 * - Cookies da sessão: usado pelo web.
 */
export async function createContext(headers: Headers): Promise<TRPCContext> {
  const supabase = await createClient();
  const bearer = headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];

  const { data } = bearer ? await supabase.auth.getUser(bearer) : await supabase.auth.getUser();
  const user = data.user;

  return {
    db: getDb(),
    user: user
      ? {
          id: user.id,
          email: (user.email ?? "").toLowerCase(),
          lastSignInAt: user.last_sign_in_at ? new Date(user.last_sign_in_at) : null,
          // O link de acesso só entra em contas que já existem (criadas com senha), então o provedor "email"
          // indica senha; `password_set` cobre quem entrou pelo Google e depois criou uma senha.
          hasPassword:
            ((user.app_metadata.providers as string[] | undefined)?.includes("email") ?? false) || user.user_metadata?.password_set === true,
        }
      : null,
    appUrl: appUrlFrom(headers),
    email: getEmailSender(),
  };
}
