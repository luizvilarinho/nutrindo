import { AREA_PREFIXES } from "@nutrindo/core";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/env";

/** Caminhos que exigem sessão: as duas áreas, o onboarding e a decisão de destino. */
const PROTECTED = [...AREA_PREFIXES.nutritionist, ...AREA_PREFIXES.patient, "/boas-vindas", "/continuar"];
/** Landing (`/`, só o caminho exato) e telas de entrada: quem já entrou segue para `/continuar`. */
const AUTH_ONLY = ["/", "/entrar", "/cadastro"];

const matches = (path: string, prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Renova a sessão do Supabase a cada requisição e repassa os cookies atualizados.
 * Checagem otimista (só a sessão, sem banco): o papel é conferido no layout de cada área e na API.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Não coloque código entre a criação do client e esta chamada.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  let target: URL | null = null;
  if (!user && matches(pathname, PROTECTED)) {
    target = new URL("/entrar", request.url);
    target.searchParams.set("next", pathname + search);
  } else if (user && matches(pathname, AUTH_ONLY)) {
    target = new URL("/continuar", request.url);
    const next = request.nextUrl.searchParams.get("next");
    if (next) target.searchParams.set("next", next);
  }
  if (!target) return response;

  // O redirecionamento leva junto os cookies renovados da sessão.
  const redirect = NextResponse.redirect(target);
  for (const cookie of response.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}
