"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Adesão de 7 ou 30 dias. */
export function useAdherence(patientId: string, days: 7 | 30) {
  const trpc = useTRPC();
  return useQuery(trpc.followUp.adherence.queryOptions({ patientId, days }));
}

/** Check-ins do paciente, do mais recente para o mais antigo. */
export function useCheckIns(patientId: string) {
  const trpc = useTRPC();
  return useQuery(trpc.followUp.checkIns.queryOptions({ patientId }));
}

/** Estado de cada dia da grade do mês ("AAAA-MM"). Ao trocar de mês, mantém o anterior até o novo chegar. */
export function useAdherenceCalendar(patientId: string, month: string) {
  const trpc = useTRPC();
  return useQuery(trpc.followUp.calendar.queryOptions({ patientId, month }, { placeholderData: keepPreviousData }));
}

/** Início: indicadores, quem precisa de atenção, rascunhos e atividade de hoje. */
export function useDashboard() {
  const trpc = useTRPC();
  return useQuery(trpc.followUp.dashboard.queryOptions());
}

/** Números do mês ("AAAA-MM"). Não mantém o mês anterior: seriam valores de um mês sob o nome de outro. */
export function useMonthOverview(month: string) {
  const trpc = useTRPC();
  return useQuery(trpc.followUp.month.queryOptions({ month }));
}

/** Busca global (pacientes e alimentos). Sem texto, não consulta. Ao digitar, mantém o resultado anterior até o novo chegar. */
export function useGlobalSearch(query: string) {
  const trpc = useTRPC();
  return useQuery(trpc.followUp.search.queryOptions({ query }, { enabled: query.trim() !== "", placeholderData: keepPreviousData }));
}
