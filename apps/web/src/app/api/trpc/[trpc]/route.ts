import { appRouter } from "@nutrindo/api";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createContext } from "@/trpc/context";

/** Erro mais interno (o do Postgres, dentro do erro do Drizzle), sem o SQL e os valores da consulta. */
function rootCause(error: unknown): { name: string; code?: string; message: string } {
  let current = error;
  while (current instanceof Error && current.cause instanceof Error) current = current.cause;
  if (!(current instanceof Error)) return { name: "Unknown", message: String(current) };
  const code = (current as { code?: unknown }).code;
  return { name: current.name, code: typeof code === "string" ? code : undefined, message: current.message };
}

function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createContext(req.headers),
    // O cliente recebe só um texto genérico (errorFormatter da API); o erro fica no log do servidor.
    // Em produção, só o erro inesperado e sem o corpo da requisição.
    onError: ({ path, error }) => {
      if (process.env.NODE_ENV === "development") console.error(`tRPC falhou em ${path ?? "?"}:`, error);
      else if (error.code === "INTERNAL_SERVER_ERROR") console.error(`tRPC falhou em ${path ?? "?"}:`, rootCause(error));
    },
  });
}

export { handler as GET, handler as POST };
