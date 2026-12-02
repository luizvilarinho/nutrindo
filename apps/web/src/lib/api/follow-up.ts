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
