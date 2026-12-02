"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Vigente, rascunhos e histórico do paciente, com energia e situação da meta. */
export function usePlanList(patientId: string | null) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.listByPatient.queryOptions({ patientId: patientId ?? "" }, { enabled: Boolean(patientId) }));
}

/** Plano com o documento e a revisão (trava do autosave). */
export function usePlan(id: string | null) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.get.queryOptions({ id: id ?? "" }, { enabled: Boolean(id) }));
}

/** Rascunhos do nutricionista, de todos os pacientes. */
export function useDrafts(enabled = true) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.drafts.queryOptions(undefined, { enabled }));
}

/** Bloqueios e avisos antes de publicar (consulta só com o diálogo aberto). */
export function usePublishChecks(id: string, enabled: boolean) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.publishChecks.queryOptions({ id }, { enabled, staleTime: 0 }));
}

export function usePdfData(id: string) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.pdfData.queryOptions({ id }));
}

/** Criar, excluir ou publicar muda as listas de planos e o resumo dos pacientes. */
function useInvalidatePlans() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.plans.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
    ]);
}

export function useCreatePlan() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.create.mutationOptions({ onSuccess }));
}

export function useCreateDraftFrom() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.createDraftFrom.mutationOptions({ onSuccess }));
}

export function useDuplicatePlan() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.duplicateToPatient.mutationOptions({ onSuccess }));
}

export function useDeleteDraft() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.deleteDraft.mutationOptions({ onSuccess }));
}

export function usePublishPlan() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.publish.mutationOptions({ onSuccess }));
}

/** Aplica um modelo de refeição a um rascunho (tela de Modelos). */
export function useApplyMealTemplate() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.applyMealTemplate.mutationOptions({ onSuccess }));
}

/**
 * Autosave do construtor. A sessão expirada é tratada pelo construtor (guarda o rascunho e pede
 * para entrar de novo). As listas ficam marcadas como desatualizadas sem buscar de novo agora.
 */
export function useSaveDraft() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.plans.saveDraft.mutationOptions({
      meta: { handlesAuth: true },
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.plans.listByPatient.pathKey(), refetchType: "none" });
        void queryClient.invalidateQueries({ queryKey: trpc.plans.drafts.pathKey(), refetchType: "none" });
        void queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey(), refetchType: "none" });
      },
    }),
  );
}

/** Meta do rascunho (própria ou a atual do paciente). O construtor busca o plano de novo depois. */
export function useSetPlanGoal() {
  const trpc = useTRPC();
  return useMutation(trpc.plans.setGoal.mutationOptions({ meta: { handlesAuth: true } }));
}

export function useSyncPlanGoal() {
  const trpc = useTRPC();
  return useMutation(trpc.plans.syncGoal.mutationOptions({ meta: { handlesAuth: true } }));
}
