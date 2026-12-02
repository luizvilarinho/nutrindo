"use client";

import type { CheckIn, CheckInStatus, PatientHome, PatientProgress } from "@nutrindo/core";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toISODate } from "@/lib/format";
import { useTRPC } from "@/trpc/client";

/** Plano vigente (versão publicada), nome da nutricionista e check-ins de hoje. Também diz se não há vínculo. */
export function usePatientHome() {
  const trpc = useTRPC();
  return useQuery(trpc.patientArea.home.queryOptions());
}

/** Adesão de 30 dias, calendário do mês ("AAAA-MM") e semana atual. Ao trocar de mês, mantém o anterior até o novo chegar. */
export function usePatientProgress(month: string, enabled = true) {
  const trpc = useTRPC();
  return useQuery(trpc.patientArea.progress.queryOptions({ month }, { placeholderData: keepPreviousData, enabled }));
}

export function usePatientProfile() {
  const trpc = useTRPC();
  return useQuery(trpc.patientArea.profile.queryOptions());
}

export function useMarkPlanRead() {
  const trpc = useTRPC();
  return useMutation(trpc.patientArea.markPlanRead.mutationOptions());
}

type CheckInInput = { planId: string; mealId: string; status: CheckInStatus; date?: string };

/** Registro local (antes da resposta): troca o status do registro do dia ou acrescenta um provisório. */
function upsertLocal(list: CheckIn[], input: CheckInInput & { date: string }): CheckIn[] {
  const at = new Date().toISOString();
  if (list.some((c) => c.mealId === input.mealId && c.date === input.date)) {
    return list.map((c) => (c.mealId === input.mealId && c.date === input.date ? { ...c, status: input.status, at } : c));
  }
  const local: CheckIn = { id: `local-${input.date}-${input.mealId}`, patientId: "", planId: input.planId, mealId: input.mealId, mealName: "", date: input.date, status: input.status, note: "", at };
  return [...list, local];
}

/**
 * Atualiza os check-ins em cache (início e progresso) na hora e devolve como desfazer.
 * Em erro, a tela volta ao que era; no fim, as consultas da área do paciente são refeitas.
 */
function useCheckInCache() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const homeKey = trpc.patientArea.home.queryKey();
  const progressKey = trpc.patientArea.progress.pathKey();

  const apply = async (edit: (list: CheckIn[]) => CheckIn[], today: boolean) => {
    await queryClient.cancelQueries({ queryKey: trpc.patientArea.pathKey() });
    const home = queryClient.getQueryData<PatientHome>(homeKey);
    const progress = queryClient.getQueriesData<PatientProgress>({ queryKey: progressKey });
    if (home && today) queryClient.setQueryData<PatientHome>(homeKey, { ...home, checkInsToday: edit(home.checkInsToday) });
    queryClient.setQueriesData<PatientProgress>({ queryKey: progressKey }, (p) => (p ? { ...p, checkIns: edit(p.checkIns) } : p));
    return () => {
      queryClient.setQueryData(homeKey, home);
      for (const [key, data] of progress) queryClient.setQueryData(key, data);
    };
  };
  const settle = () => queryClient.invalidateQueries({ queryKey: trpc.patientArea.pathKey() });
  return { apply, settle };
}

/** Check-in de um toque: aparece na hora e volta atrás se não salvar. */
export function useUpsertCheckIn() {
  const trpc = useTRPC();
  const cache = useCheckInCache();
  return useMutation(
    trpc.patientArea.checkIn.upsert.mutationOptions({
      onMutate: async (input) => {
        const date = input.date ?? toISODate();
        const undo = await cache.apply((list) => upsertLocal(list, { ...input, date }), date === toISODate());
        return { undo };
      },
      onError: (_error, _input, context) => context?.undo(),
      onSettled: cache.settle,
    }),
  );
}

/** Comentário do check-in: aparece na hora e volta atrás se não salvar. */
export function useSetCheckInNote() {
  const trpc = useTRPC();
  const cache = useCheckInCache();
  return useMutation(
    trpc.patientArea.checkIn.setNote.mutationOptions({
      onMutate: async (input) => {
        const undo = await cache.apply((list) => list.map((c) => (c.id === input.id ? { ...c, note: input.note.trim() } : c)), true);
        return { undo };
      },
      onError: (_error, _input, context) => context?.undo(),
      onSettled: cache.settle,
    }),
  );
}
