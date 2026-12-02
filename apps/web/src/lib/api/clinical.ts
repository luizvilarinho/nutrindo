"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Atualiza a página do paciente que recebeu a gravação. */
function useInvalidatePatient() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return (_data: unknown, variables: { patientId: string }) =>
    queryClient.invalidateQueries({ queryKey: trpc.patients.get.queryKey({ id: variables.patientId }) });
}

export function useSaveAnamnesis() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePatient();
  return useMutation(trpc.clinical.saveAnamnesis.mutationOptions({ onSuccess }));
}

export function useAddAssessment() {
  const trpc = useTRPC();
  const onSuccess = useInvalidatePatient();
  return useMutation(trpc.clinical.addAssessment.mutationOptions({ onSuccess }));
}

/** A meta nova também muda a situação da meta de cada plano (aba Planos). */
export function useSaveGoal() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const invalidatePatient = useInvalidatePatient();
  return useMutation(
    trpc.clinical.saveGoal.mutationOptions({
      onSuccess: (data, variables) =>
        Promise.all([
          invalidatePatient(data, variables),
          queryClient.invalidateQueries({ queryKey: trpc.plans.listByPatient.queryKey({ patientId: variables.patientId }) }),
        ]),
    }),
  );
}
