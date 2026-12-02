import "server-only";
import type { TRPCContext } from "@nutrindo/api";
import { getDb } from "@nutrindo/db";
import { createClient } from "@/lib/supabase/server";
import { getEmailSender } from "@/server/email";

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
          hasPassword: (user.app_metadata.providers as string[] | undefined)?.includes("email") ?? false,
        }
      : null,
    appUrl: process.env.APP_URL ?? "",
    email: getEmailSender(),
  };
}
