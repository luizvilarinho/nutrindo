"use client";

import type { PatientListFilter } from "@nutrindo/core";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Lista filtrada e ordenada no servidor. Ao trocar o filtro, mantém a lista anterior até a nova chegar. */
export function usePatientList(filter: PatientListFilter, enabled = true) {
  const trpc = useTRPC();
  return useQuery(trpc.patients.list.queryOptions(filter, { placeholderData: keepPreviousData, enabled }));
}

/** Paciente com convite, consentimentos, anamnese, avaliações, metas e o resumo do acompanhamento. */
export function usePatient(id: string | null) {
  const trpc = useTRPC();
  return useQuery(trpc.patients.get.queryOptions({ id: id ?? "" }, { enabled: Boolean(id) }));
}

/**
 * Total de pacientes e quantos estão ativos. Contrato com a Equipe Beta ("Meu plano"):
 * `{ total, active, isPending }` (zeros enquanto carrega).
 */
export function usePatientCount() {
  const trpc = useTRPC();
  // O menu lateral lê em toda tela; criar, importar e ativar invalidam `patients`.
  const q = useQuery(trpc.patients.count.queryOptions(undefined, { staleTime: 5 * 60 * 1000 }));
  // `loaded`: a contagem chegou (em erro, não chega), para nada ser decidido sobre o 0 provisório.
  return {
    total: q.data?.total ?? 0,
    active: q.data?.active ?? 0,
    isPending: q.isPending,
    loaded: q.data !== undefined,
    /** A leitura falhou e não há dado: o 0 devolvido não é o real. */
    isError: q.isError && q.data === undefined,
    refetch: q.refetch,
  };
}

/**
 * Invalida tudo de `patients` (lista, página, contagem), o Início e a busca (`followUp`) e os dados
 * do PDF (nome e "ocultar números" do paciente).
 */
function useInvalidatePatients() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.followUp.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.plans.pdfData.pathKey() }),
    ]);
}

export function useCreatePatient() {
  const trpc = useTRPC();
  const invalidate = useInvalidatePatients();
  return useMutation(trpc.patients.create.mutationOptions({ onSuccess: invalidate }));
}

export function useUpdatePatient() {
  const trpc = useTRPC();
  const invalidate = useInvalidatePatients();
  return useMutation(trpc.patients.update.mutationOptions({ onSuccess: invalidate }));
}

export function useSetPatientActive() {
  const trpc = useTRPC();
  const invalidate = useInvalidatePatients();
  return useMutation(trpc.patients.setActive.mutationOptions({ onSuccess: invalidate }));
}

export function useSetHideNumbers() {
  const trpc = useTRPC();
  const invalidate = useInvalidatePatients();
  return useMutation(trpc.patients.setHideNumbers.mutationOptions({ onSuccess: invalidate }));
}

export function useImportPatients() {
  const trpc = useTRPC();
  const invalidate = useInvalidatePatients();
  return useMutation(trpc.patients.importBatch.mutationOptions({ onSuccess: invalidate }));
}
