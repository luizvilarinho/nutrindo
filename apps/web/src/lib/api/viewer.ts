"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useTRPC } from "@/trpc/client";

/** Quem está logado: perfil, nutricionista e vínculos como paciente. */
export function useViewer() {
  const trpc = useTRPC();
  return useQuery(trpc.viewer.me.queryOptions());
}

export function useCompleteOnboarding() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.viewer.completeOnboarding.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.viewer.pathKey() }),
    }),
  );
}

/** Sai da conta: encerra a sessão do Supabase, limpa os dados em cache e volta para a entrada. */
export function useSignOut() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useCallback(async () => {
    await createClient().auth.signOut();
    queryClient.clear();
    router.push("/entrar");
    router.refresh();
  }, [queryClient, router]);
}
