"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Contratações com saldo e histórico do paciente. */
export function useCare(patientId: string) {
  const trpc = useTRPC();
  return useQuery(trpc.care.byPatient.queryOptions({ patientId }));
}

/**
 * Todo lançamento muda a aba, os selos do paciente e da lista (`patients`), as cobranças abertas (`pix`) e a tela do mês.
 * Também depois de erro: a tela pode estar com um saldo antigo.
 */
function useCareSettled() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return {
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: trpc.care.pathKey() }),
        queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
        queryClient.invalidateQueries({ queryKey: trpc.pix.pathKey() }),
        queryClient.invalidateQueries({ queryKey: trpc.followUp.month.pathKey() }),
      ]),
  };
}

export function useCreatePackage() {
  const trpc = useTRPC();
  return useMutation(trpc.care.createPackage.mutationOptions(useCareSettled()));
}

/** Corrige os dados de uma contratação; pagamentos e consultas não mudam. */
export function useUpdatePackage() {
  const trpc = useTRPC();
  return useMutation(trpc.care.updatePackage.mutationOptions(useCareSettled()));
}

export function useClosePackage() {
  const trpc = useTRPC();
  return useMutation(trpc.care.closePackage.mutationOptions(useCareSettled()));
}

export function useVoidPackage() {
  const trpc = useTRPC();
  return useMutation(trpc.care.voidPackage.mutationOptions(useCareSettled()));
}

export function useAddPayment() {
  const trpc = useTRPC();
  return useMutation(trpc.care.addPayment.mutationOptions(useCareSettled()));
}

export function useVoidPayment() {
  const trpc = useTRPC();
  return useMutation(trpc.care.voidPayment.mutationOptions(useCareSettled()));
}

export function useAddSession() {
  const trpc = useTRPC();
  return useMutation(trpc.care.addSession.mutationOptions(useCareSettled()));
}

export function useVoidSession() {
  const trpc = useTRPC();
  return useMutation(trpc.care.voidSession.mutationOptions(useCareSettled()));
}

/** Cria o link de cobrança por Pix (o anterior da mesma contratação deixa de valer). */
export function useCreateCharge() {
  const trpc = useTRPC();
  return useMutation(trpc.care.createCharge.mutationOptions(useCareSettled()));
}

/** Página pública de pagamento. */
export function usePublicCharge(token: string) {
  const trpc = useTRPC();
  return useQuery(trpc.care.publicCharge.queryOptions({ token }));
}
