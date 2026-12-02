import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Link dos e-mails do Auth (link de acesso, confirmação de cadastro e recuperação de senha).
 * Usa o `token_hash`, que funciona em qualquer navegador (não depende do PKCE).
 */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");

  let ok = false;
  if (tokenHash && (type === "email" || type === "recovery")) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    ok = !error;
  }

  if (!ok) redirect("/entrar?erro=link");
  redirect(type === "recovery" ? "/recuperar-acesso/nova-senha" : "/continuar");
}
