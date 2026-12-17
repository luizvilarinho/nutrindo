"use client";

import type { AppRouter } from "@nutrindo/api";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, loggerLink } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { useState } from "react";
import superjson from "superjson";
import { isUnauthorized } from "@/lib/api/errors";
import { makeQueryClient } from "./query-client";

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

let browserQueryClient: QueryClient | undefined;

function getQueryClient() {
  if (typeof window === "undefined") return makeQueryClient();
  return (browserQueryClient ??= makeQueryClient());
}

export function TRPCReactProvider({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [
        // O 401 é esperado em telas abertas sem sessão (ex.: `viewer.me` no convite) e não vira erro no console.
        loggerLink({
          enabled: (opts) => process.env.NODE_ENV === "development" && !(opts.direction === "down" && isUnauthorized(opts.result)),
        }),
        // URL longa vira mais de um pedido (cabeçalho do Node tem limite de 16 KB, com os cookies).
        httpBatchLink({ url: "/api/trpc", transformer: superjson, maxURLLength: 6000 }),
      ],
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
