"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Perfil profissional, preferências e se a conta tem senha. */
export function useSettings() {
  const trpc = useTRPC();
  return useQuery(trpc.settings.get.queryOptions());
}

/** Salva perfil ou preferências. O nome e o CRN também aparecem no menu (viewer) e as preferências mudam a lista e o Início. */
export function useUpdateSettings() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.settings.update.mutationOptions({
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.settings.pathKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.viewer.pathKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.followUp.pathKey() }),
        ]),
    }),
  );
}
