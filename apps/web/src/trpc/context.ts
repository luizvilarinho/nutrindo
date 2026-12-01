import "server-only";
import type { TRPCContext } from "@nutrindo/api";
import { getDb } from "@nutrindo/db";
import { createClient } from "@/lib/supabase/server";

/**
 * Identifica o usuário de duas formas:
 * - Header `Authorization: Bearer <jwt>`: usado pelo app mobile no futuro.
 * - Cookies da sessão: usado pelo web.
 */
export async function createContext(headers: Headers): Promise<TRPCContext> {
  const supabase = await createClient();
  const bearer = headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];

  const { data } = bearer ? await supabase.auth.getUser(bearer) : await supabase.auth.getUser();

  return { db: getDb(), userId: data.user?.id ?? null };
}
