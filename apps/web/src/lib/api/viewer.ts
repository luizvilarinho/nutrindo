"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useTRPC } from "@/trpc/client";

/**
 * Quem está logado: perfil, nutricionista e vínculos como paciente.
 * `handlesAuth`: em página pública, sem sessão a consulta só falha (não manda para a entrada).
 */
export function useViewer({ handlesAuth = false }: { handlesAuth?: boolean } = {}) {
  const trpc = useTRPC();
  // Muda pouco (onboarding e perfil invalidam): não busca de novo a cada tela.
  return useQuery(trpc.viewer.me.queryOptions(undefined, { staleTime: VIEWER_STALE_MS, ...(handlesAuth ? { meta: { handlesAuth: true } } : {}) }));
}

const VIEWER_STALE_MS = 5 * 60 * 1000;

export function useCompleteOnboarding() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.viewer.completeOnboarding.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.viewer.pathKey() }),
    }),
  );
}

/**
 * Sai da conta: encerra a sessão do Supabase, limpa os dados em cache e volta para a entrada (ou `to`).
 * Navegação completa (não o router): o cache do router guarda telas da sessão que acabou, e entrar de novo na mesma aba travava.
 */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useCallback(
    async (to = "/entrar") => {
      // Só esta sessão: o padrão do supabase-js ("global") derrubaria a conta nos outros aparelhos.
      await createClient().auth.signOut({ scope: "local" });
      queryClient.clear();
      window.location.assign(to);
    },
    [queryClient],
  );
}
