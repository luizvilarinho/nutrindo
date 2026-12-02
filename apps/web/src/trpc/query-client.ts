import { defaultShouldDehydrateQuery, MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import superjson from "superjson";
import { errorCode } from "@/lib/api/errors";

/** Erros que não melhoram tentando de novo. */
const NO_RETRY = new Set(["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "BAD_REQUEST", "CONFLICT", "PRECONDITION_FAILED"]);

/** Sessão expirada: volta para a entrada e depois para onde estava. `meta.handlesAuth` trata sozinho. */
function onAuthError(error: unknown, meta: Record<string, unknown> | undefined) {
  if (typeof window === "undefined" || meta?.handlesAuth || errorCode(error) !== "UNAUTHORIZED") return;
  const next = window.location.pathname + window.location.search;
  // Navegação completa (não o router): descarta o estado da sessão que expirou.
  const target = new URL("/entrar", window.location.origin);
  target.searchParams.set("next", next);
  window.location.assign(target);
}

export function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: (error, query) => onAuthError(error, query.meta) }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => onAuthError(error, mutation.meta),
    }),
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000,
        retry: (failureCount, error) => !NO_RETRY.has(errorCode(error) ?? "") && failureCount < 2,
      },
      dehydrate: {
        serializeData: superjson.serialize,
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) || query.state.status === "pending",
      },
      hydrate: { deserializeData: superjson.deserialize },
    },
  });
}
