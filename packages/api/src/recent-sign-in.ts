import { TRPCError } from "@trpc/server";
import type { AuthUser } from "./trpc";

/** Há quanto tempo, no máximo, a pessoa entrou para exportar (tudo ou o mês) ou mudar os dados para receber. */
const RECENT_SIGN_IN_MS = 15 * 60 * 1000;

/** A entrada recente é a desta sessão (não a última da conta, que pode ter sido em outro aparelho). */
export function isRecentSignIn(user: AuthUser): boolean {
  return Date.now() - (user.sessionSignedInAt?.getTime() ?? 0) <= RECENT_SIGN_IN_MS;
}

/** Ação sensível: sem entrada recente responde PRECONDITION_FAILED, e a tela pede a senha ou um login novo. */
export function assertRecentSignIn(user: AuthUser, message: string): void {
  if (!isRecentSignIn(user)) throw new TRPCError({ code: "PRECONDITION_FAILED", message });
}
