"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Datas das últimas 5 exportações. */
export function useRecentExports() {
  const trpc = useTRPC();
  return useQuery(trpc.exports.recent.queryOptions());
}

/** Exportação completa (arquivos para o .zip). PRECONDITION_FAILED: precisa entrar de novo. */
export function useExportAll() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(trpc.exports.full.mutationOptions({ onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.exports.recent.queryKey() }) }));
}

/** Planilha do mês (arquivos para o .xlsx). PRECONDITION_FAILED: precisa entrar de novo. */
export function useExportMonth() {
  const trpc = useTRPC();
  return useMutation(trpc.exports.month.mutationOptions());
}
