"use client";

import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

export function ApiStatus() {
  const trpc = useTRPC();
  const ping = useQuery(trpc.health.ping.queryOptions());

  if (ping.isPending) return <p className="text-sm opacity-60">Verificando API…</p>;
  if (ping.isError) return <p className="text-sm text-red-600">API indisponível</p>;

  return (
    <p className="text-sm text-green-700 dark:text-green-400">
      API ok · {ping.data.at.toLocaleTimeString("pt-BR")}
    </p>
  );
}
