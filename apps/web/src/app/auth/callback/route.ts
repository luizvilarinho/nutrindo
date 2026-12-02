import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Volta do Google: troca o `code` pela sessão. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");

  let ok = false;
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  }

  redirect(ok ? "/continuar" : "/entrar?erro=google");
}
