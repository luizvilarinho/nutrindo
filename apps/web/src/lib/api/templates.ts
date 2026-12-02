"use client";

import type { Template } from "@nutrindo/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Modelos do nutricionista (de um tipo ou todos), mais recentes primeiro. */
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

export function useDeleteTemplate() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateTemplates();
  return useMutation(trpc.templates.delete.mutationOptions({ onSuccess }));
}
