"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { withContent } from "@nutrindo/core";
import { useTRPC } from "@/trpc/client";

/** Vigente, rascunhos e histórico do paciente, com energia e situação da meta. */
export function usePlanList(patientId: string | null) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.listByPatient.queryOptions({ patientId: patientId ?? "" }, { enabled: Boolean(patientId) }));
}

/**
 * Plano com o documento e a revisão (trava do autosave). Busca de novo a cada abertura: outra aba
 * pode ter gravado; a versão nova entra no construtor se não houver edição local.
 */
export function usePlan(id: string | null) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.get.queryOptions({ id: id ?? "" }, { enabled: Boolean(id), refetchOnMount: "always" }));
}

/** Rascunhos do nutricionista, de todos os pacientes. */
export function useDrafts(enabled = true) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.drafts.queryOptions(undefined, { enabled }));
}

export function usePdfData(id: string) {
  const trpc = useTRPC();
  return useQuery(trpc.plans.pdfData.queryOptions({ id }));
}

/** Criar, excluir ou publicar muda as listas de planos, o resumo dos pacientes e o Início. */
export function useInvalidatePlans() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.plans.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.followUp.pathKey() }),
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

/** Abre a edição do plano publicado (ou retoma a que já estiver aberta). */
export function useEditPlan() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.edit.mutationOptions({ onSuccess }));
}

/** Tira o plano do ar: o paciente deixa de ver, e ele vai para o histórico. */
export function useUnpublishPlan() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.unpublish.mutationOptions({ onSuccess }));
}

/** Orientações gerais ou suplementação do plano publicado, sem nova versão. */
export function useUpdatePlanNotes() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.updateNotes.mutationOptions({ onSuccess }));
}

/** Fim do plano publicado, sem nova versão. */
export function useSetPlanEnd() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.setEndDate.mutationOptions({ onSuccess }));
}

/** Aplica um modelo de refeição a um rascunho (tela de Modelos). */
export function useApplyMealTemplate() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePlans();
  return useMutation(trpc.plans.applyMealTemplate.mutationOptions({ onSuccess }));
}

/**
 * Autosave do construtor. A sessão expirada é tratada pelo construtor (guarda o rascunho e pede
 * para entrar de novo). O plano em cache passa a ser o que foi gravado (com a revisão nova), para o
 * construtor reabrir com ele; as listas ficam marcadas como desatualizadas sem buscar de novo agora.
 */
export function useSaveDraft() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.plans.saveDraft.mutationOptions({
      meta: { handlesAuth: true },
      onSuccess: (saved, input) => {
        queryClient.setQueryData(trpc.plans.get.queryKey({ id: input.id }), (old) => {
          if (!old) return old;
          return {
            ...old,
            revision: saved.revision,
            plan: {
              ...withContent(old.plan, input.content),
              title: input.title.trim() || "Novo plano",
              updatedAt: saved.updatedAt.toISOString(),
            },
          };
        });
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
