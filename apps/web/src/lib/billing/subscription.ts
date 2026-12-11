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

/** Por quanto tempo a tela de retorno consulta enquanto o pagamento está em processamento. */
const POLL_LIMIT_MS = 60_000;

/** Contratação em processamento ou subida aguardando o pagamento da diferença. */
function awaitingPayment(view: Subscription | undefined): boolean {
  return view?.pending?.state === "processando" || Boolean(view?.upgrade);
}

/**
 * Assinatura da conta logada (a gratuita enquanto carrega; veja `isPending`).
 * `pollWhilePending`: consulta a cada 3 s enquanto há pagamento em processamento (contratação ou
 * diferença da subida), por até 60 s (cada leitura confere no Mercado Pago). Depois disso, `timedOut`.
 */
export function useSubscription({ pollWhilePending = false }: { pollWhilePending?: boolean } = {}) {
  const trpc = useTRPC();
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!pollWhilePending) return;
    const timer = setTimeout(() => setExpired(true), POLL_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [pollWhilePending]);
  const q = useQuery(
    trpc.subscription.get.queryOptions(undefined, {
      staleTime: 60_000,
      refetchInterval: (query) => (pollWhilePending && !expired && awaitingPayment(query.state.data) ? 3000 : false),
    }),
  );
  return { ...(q.data ?? FREE_VIEW), isPending: q.isPending, timedOut: pollWhilePending && expired && awaitingPayment(q.data) };
}

/** Orçamento da subida (diferença proporcional calculada no servidor com as datas do Mercado Pago). */
export function useUpgradeQuote(planId: PlanId, enabled: boolean) {
  const trpc = useTRPC();
  return useQuery(trpc.subscription.upgradeQuote.queryOptions({ planId }, { enabled, staleTime: 60_000, retry: false }));
}

/** Mensagem de erro das ações: sem Mercado Pago configurado, o servidor responde PRECONDITION_FAILED. */
export function subscriptionErrorMessage(error: unknown, fallback: string): string {
  return errorCode(error) === "PRECONDITION_FAILED" ? "O pagamento está indisponível no momento. Tente mais tarde." : errorMessage(error, fallback);
}

/** Ações sobre a assinatura. Contratar, regularizar e pagar a diferença da subida levam ao Mercado Pago. */
export function useSubscriptionActions() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: trpc.subscription.pathKey() });
  const goTo = async ({ url }: { url: string }) => {
    await invalidate();
    window.location.assign(url);
  };
  return {
    startCheckout: useMutation(trpc.subscription.startCheckout.mutationOptions({ onSuccess: goTo })),
    regularize: useMutation(trpc.subscription.regularize.mutationOptions({ onSuccess: goTo })),
    upgrade: useMutation(
      trpc.subscription.upgrade.mutationOptions({ onSuccess: ({ url }) => (url ? goTo({ url }) : invalidate()) }),
    ),
    scheduleDowngrade: useMutation(trpc.subscription.scheduleDowngrade.mutationOptions({ onSuccess: invalidate })),
    cancelScheduledChange: useMutation(trpc.subscription.cancelScheduledChange.mutationOptions({ onSuccess: invalidate })),
    cancel: useMutation(trpc.subscription.cancel.mutationOptions({ onSuccess: invalidate })),
  };
}
