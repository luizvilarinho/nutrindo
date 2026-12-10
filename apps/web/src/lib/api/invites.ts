"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** O convite muda a lista, a página do paciente e o Início ("Precisam de atenção"). */
function useInvalidateInvites() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.followUp.pathKey() }),
    ]);
}

/** Convite novo (revoga o pendente). */
export function useCreateInvite() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateInvites();
  return useMutation(trpc.invites.create.mutationOptions({ onSuccess }));
}

export function useRevokeInvite() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateInvites();
  return useMutation(trpc.invites.revoke.mutationOptions({ onSuccess }));
}

/** Convites pendentes dos pacientes da fila (desligada sem pacientes). */
export function useInviteQueue(patientIds: string[]) {
  const trpc = useTRPC();
  return useQuery(trpc.invites.queue.queryOptions({ patientIds }, { enabled: patientIds.length > 0 }));
}

/** Prévia pública do convite. */
export function useInvitePreview(token: string) {
  const trpc = useTRPC();
  return useQuery(trpc.invites.preview.queryOptions({ token }));
}

/** Aceite do convite: o vínculo novo muda as áreas de quem está logado. */
export function useAcceptInvite() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.invites.accept.mutationOptions({
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.viewer.pathKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.invites.pathKey() }),
          // O nutricionista pode ter aberto a área do paciente vazia antes de aceitar o próprio convite.
          queryClient.invalidateQueries({ queryKey: trpc.patientArea.pathKey() }),
        ]),
    }),
  );
}
