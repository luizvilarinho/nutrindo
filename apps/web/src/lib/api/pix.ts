"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Dados para receber, cobranças em aberto e se a entrada é recente (exigida para mudar a chave). */
export function usePixSettings() {
  const trpc = useTRPC();
  return useQuery(trpc.pix.get.queryOptions());
}

/** A chave também decide se dá para cobrar (`care`), e trocá-la invalida as cobranças abertas. */
function useInvalidatePix() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.pix.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.care.pathKey() }),
    ]);
}

export function useSavePix() {
  const trpc = useTRPC();
  const invalidate = useInvalidatePix();
  return useMutation(trpc.pix.save.mutationOptions({ onSuccess: invalidate }));
}

export function useRemovePix() {
  const trpc = useTRPC();
  const invalidate = useInvalidatePix();
  return useMutation(trpc.pix.remove.mutationOptions({ onSuccess: invalidate }));
}
