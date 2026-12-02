import type { AppRouter } from "@nutrindo/api";
import { TRPCClientError } from "@trpc/client";

type ApiError = TRPCClientError<AppRouter>;

function asApiError(error: unknown): ApiError | null {
  return error instanceof TRPCClientError ? (error as ApiError) : null;
}

/** Código do erro da API (`UNAUTHORIZED`, `NOT_FOUND`…), ou null se não veio da API. */
export function errorCode(error: unknown): string | null {
  return asApiError(error)?.data?.code ?? null;
}

/** Recurso inexistente, de outra pessoa ou com id inválido. */
export function isNotFound(error: unknown): boolean {
  const e = asApiError(error);
  if (!e?.data) return false;
  if (e.data.code === "NOT_FOUND") return true;
  if (e.data.code !== "BAD_REQUEST") return false;
  return (e.data.zodError ?? []).some((issue) => {
    const key = issue.path.at(-1);
    return key === "id" || (typeof key === "string" && key.endsWith("Id"));
  });
}

export function isConflict(error: unknown): boolean {
  return errorCode(error) === "CONFLICT";
}

export function isUnauthorized(error: unknown): boolean {
  return errorCode(error) === "UNAUTHORIZED";
}

/**
 * Mensagem para a tela. Só usa o texto do servidor em BAD_REQUEST (regra nossa, sem erro de
 * validação do zod) e CONFLICT, que são escritos em português; o resto cai no `fallback`.
 */
export function errorMessage(error: unknown, fallback: string): string {
  const e = asApiError(error);
  if (!e?.data) return fallback;
  if (e.data.code === "CONFLICT") return e.message;
  if (e.data.code === "BAD_REQUEST" && !e.data.zodError) return e.message;
  return fallback;
}
