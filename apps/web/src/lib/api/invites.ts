"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

/** Convite novo (revoga o pendente). Atualiza a lista e a página do paciente. */
export function useCreateInvite() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.invites.create.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
    }),
  );
}

export function useRevokeInvite() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.invites.revoke.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.patients.pathKey() }),
    }),
  );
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
        ]),
    }),
  );
}
