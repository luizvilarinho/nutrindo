"use client";

// Ponto único de leitura e escrita da assinatura. O estado vem da API (Mercado Pago); nada é decidido no navegador.
import type { PlanId, SubscriptionView } from "@nutrindo/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { errorCode, errorMessage } from "@/lib/api/errors";
import { useTRPC } from "@/trpc/client";

export type Subscription = SubscriptionView;

const FREE_VIEW: Subscription = {
  planId: "inicial",
  status: "free",
  method: null,
  nextChargeAt: null,
  scheduledPlanId: null,
  scheduledAt: null,
  overdueSince: null,
  overdueUntil: null,
  paidUntil: null,
  pending: null,
  upgrade: null,
};

/** Por quanto tempo a tela de pagamento consulta, por padrão, enquanto o pagamento está em processamento. */
const POLL_LIMIT_MS = 60_000;

/** Contratação em processamento ou subida aguardando o pagamento da diferença. */
function awaitingPayment(view: Subscription | undefined): boolean {
  return view?.pending?.state === "processando" || Boolean(view?.upgrade);
}

/**
 * Assinatura da conta logada (a gratuita enquanto carrega ou se a leitura falha; veja `isPending` e `isError`).
 * `pollWhilePending`: consulta a cada `pollIntervalMs` (3 s) enquanto há pagamento em processamento
 * (contratação ou diferença da subida), por até `pollLimitMs` (60 s; cada leitura confere no Mercado Pago).
 * Depois disso, `timedOut`.
 */
export function useSubscription({
  pollWhilePending = false,
  pollLimitMs = POLL_LIMIT_MS,
  pollIntervalMs = 3000,
}: { pollWhilePending?: boolean; pollLimitMs?: number; pollIntervalMs?: number } = {}) {
  const trpc = useTRPC();
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!pollWhilePending) return;
    const timer = setTimeout(() => setExpired(true), pollLimitMs);
    return () => clearTimeout(timer);
  }, [pollWhilePending, pollLimitMs]);
  const q = useQuery(
    trpc.subscription.get.queryOptions(undefined, {
      staleTime: 60_000,
      refetchInterval: (query) => (pollWhilePending && !expired && awaitingPayment(query.state.data) ? pollIntervalMs : false),
    }),
  );
  return {
    ...(q.data ?? FREE_VIEW),
    isPending: q.isPending,
    /** A leitura falhou e não há dado: a faixa gratuita devolvida não é a real. */
    isError: q.isError && q.data === undefined,
    refetch: q.refetch,
    isFetching: q.isFetching,
    timedOut: pollWhilePending && expired && awaitingPayment(q.data),
  };
}

/** Orçamento da subida (diferença proporcional calculada no servidor com as datas do Mercado Pago). */
export function useUpgradeQuote(planId: PlanId, enabled: boolean) {
  const trpc = useTRPC();
  return useQuery(trpc.subscription.upgradeQuote.queryOptions({ planId }, { enabled, staleTime: 60_000, retry: false }));
}

/** Pix da subida para aquela faixa, enquanto a troca vale (lido do banco, para mostrar de novo). */
export function useUpgradePix(planId: PlanId, enabled: boolean) {
  const trpc = useTRPC();
  return useQuery(trpc.subscription.upgradePix.queryOptions({ planId }, { enabled, staleTime: 0, retry: false }));
}

/** Mensagem de erro das ações: sem Mercado Pago configurado, o servidor responde PRECONDITION_FAILED. */
export function subscriptionErrorMessage(error: unknown, fallback: string): string {
  return errorCode(error) === "PRECONDITION_FAILED" ? "O pagamento está indisponível no momento. Tente mais tarde." : errorMessage(error, fallback);
}

/** Ações sobre a assinatura. Todas acontecem na própria tela: nada sai do Nutrindo. */
export function useSubscriptionActions() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: trpc.subscription.pathKey() });
  // Pagamentos: sem esperar a releitura, para a tela trocar para o resultado antes de a faixa mudar.
  const refresh = () => {
    void invalidate();
  };
  return {
    startCheckout: useMutation(trpc.subscription.startCheckout.mutationOptions({ onSuccess: refresh })),
    regularize: useMutation(trpc.subscription.regularize.mutationOptions({ onSuccess: refresh })),
    upgrade: useMutation(trpc.subscription.upgrade.mutationOptions({ onSuccess: refresh })),
    scheduleDowngrade: useMutation(trpc.subscription.scheduleDowngrade.mutationOptions({ onSuccess: invalidate })),
    cancelScheduledChange: useMutation(trpc.subscription.cancelScheduledChange.mutationOptions({ onSuccess: invalidate })),
    cancel: useMutation(trpc.subscription.cancel.mutationOptions({ onSuccess: invalidate })),
  };
}
