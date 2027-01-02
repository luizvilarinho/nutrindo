"use client";

import type { Template } from "@nutrindo/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Modelos do nutricionista (de um tipo ou todos), mais recentes primeiro, e depois os prontos do Nutrindo. */
export function useTemplates(kind?: Template["kind"], enabled = true) {
  const trpc = useTRPC();
  return useQuery(trpc.templates.list.queryOptions({ kind }, { enabled }));
}

export function useTemplate(id: string) {
  const trpc = useTRPC();
  return useQuery(trpc.templates.get.queryOptions({ id }));
}

function useInvalidateTemplates() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: trpc.templates.pathKey() });
}

export function useSaveTemplateFromPlan() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateTemplates();
  return useMutation(trpc.templates.saveFromPlan.mutationOptions({ onSuccess }));
}

export function useSaveTemplateFromMeal() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateTemplates();
  return useMutation(trpc.templates.saveFromMeal.mutationOptions({ onSuccess }));
}

export function useRenameTemplate() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateTemplates();
  return useMutation(trpc.templates.rename.mutationOptions({ onSuccess }));
}

export function useUpdateTemplateDescription() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateTemplates();
  return useMutation(trpc.templates.updateDescription.mutationOptions({ onSuccess }));
}

/**
 * Atualiza só as listas: refazer o detalhe do modelo excluído daria 404 enquanto o detalhe ainda está
 * na tela (antes de voltar para a lista). O detalhe sai do cache sozinho depois.
 */
export function useDeleteTemplate() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.templates.delete.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.templates.list.pathKey() }),
    }),
  );
}
