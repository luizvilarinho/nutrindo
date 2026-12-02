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

/** Primeira leitura do plano. Marca o plano em cache como lido, para Hoje e Plano não chamarem de novo. */
export function useMarkPlanRead() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.patientArea.markPlanRead.mutationOptions({
      onSuccess: (_data, { planId }) =>
        queryClient.setQueryData<PatientHome>(trpc.patientArea.home.queryKey(), (home) =>
          home?.plan?.id === planId && !home.plan.firstOpenedAt ? { ...home, plan: { ...home.plan, firstOpenedAt: new Date().toISOString() } } : home,
        ),
    }),
  );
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

/** Na lista atual, volta só os registros de `match` ao que eram antes (os outros ficam como estão). */
function restoreItems(current: CheckIn[], before: CheckIn[], match: (c: CheckIn) => boolean): CheckIn[] {
  return [...current.filter((c) => !match(c)), ...before.filter(match)];
}

/**
 * Atualiza os check-ins em cache (início e progresso) na hora e devolve como desfazer.
 * Em erro, só o registro daquela refeição e data volta ao que era (outro toque em voo continua na
 * tela). As consultas da área do paciente são refeitas quando o último registro em voo termina.
 */
function useCheckInCache() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const homeKey = trpc.patientArea.home.queryKey();
  const progressKey = trpc.patientArea.progress.pathKey();

  const apply = async (edit: (list: CheckIn[]) => CheckIn[], today: boolean, match: (c: CheckIn) => boolean) => {
    await queryClient.cancelQueries({ queryKey: trpc.patientArea.pathKey() });
    const home = queryClient.getQueryData<PatientHome>(homeKey);
    const progress = queryClient.getQueriesData<PatientProgress>({ queryKey: progressKey });
    if (home && today) queryClient.setQueryData<PatientHome>(homeKey, { ...home, checkInsToday: edit(home.checkInsToday) });
    queryClient.setQueriesData<PatientProgress>({ queryKey: progressKey }, (p) => (p ? { ...p, checkIns: edit(p.checkIns) } : p));
    return () => {
      if (home && today) {
        queryClient.setQueryData<PatientHome>(homeKey, (h) => (h ? { ...h, checkInsToday: restoreItems(h.checkInsToday, home.checkInsToday, match) } : h));
      }
      for (const [key, data] of progress) {
        if (!data) continue;
        queryClient.setQueryData<PatientProgress>(key, (p) => (p ? { ...p, checkIns: restoreItems(p.checkIns, data.checkIns, match) } : p));
      }
    };
  };
  // Durante o `onSettled`, a própria mutação ainda conta como em voo.
  const settle = () => {
    if (queryClient.isMutating({ mutationKey: trpc.patientArea.checkIn.pathKey() }) > 1) return;
    return queryClient.invalidateQueries({ queryKey: trpc.patientArea.pathKey() });
  };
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
        const undo = await cache.apply(
          (list) => upsertLocal(list, { ...input, date }),
          date === toISODate(),
          (c) => c.mealId === input.mealId && c.date === date,
        );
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
        const undo = await cache.apply(
          (list) => list.map((c) => (c.id === input.id ? { ...c, note: input.note.trim() } : c)),
          true,
          (c) => c.id === input.id,
        );
        return { undo };
      },
      onError: (_error, _input, context) => context?.undo(),
      onSettled: cache.settle,
    }),
  );
}
