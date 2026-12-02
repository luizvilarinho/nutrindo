// Assinatura simulada: a faixa escolhida fica só neste navegador, guardada por conta.
// Ponto único de leitura (`useSubscription`) e de escrita (`useSubscriptionActions`); o backend troca este arquivo.
import { useEffect, useSyncExternalStore } from "react";
import { useViewer } from "@/lib/api/viewer";
import { addDays, toISODate } from "@/lib/format";
import { PLANS, findPlan, type PaymentMethod, type PlanId } from "./plans";
import { usePatientUsage } from "./usage";

export type Subscription = {
  /** Faixa em vigor. */
  planId: PlanId;
  method: PaymentMethod | null;
  /** "AAAA-MM-DD"; `null` na faixa gratuita. */
  nextChargeAt: string | null;
  /** Mudança para uma faixa menor, agendada para a próxima cobrança. */
  scheduledPlanId: PlanId | null;
  /** "AAAA-MM-DD" do pagamento que falhou; `null` = em dia. */
  overdueSince: string | null;
};

/** Uma chave por conta: trocar de conta no mesmo navegador não herda a assinatura da anterior. */
const STORAGE_PREFIX = "nutrindo:assinatura-simulada:v1";

const FREE: Subscription = { planId: "inicial", method: null, nextChargeAt: null, scheduledPlanId: null, overdueSince: null };

/** Escolha guardada por conta (`null` = a conta ainda não escolheu faixa). */
const stored = new Map<string, Subscription | null>();
const listeners = new Set<() => void>();

function nextMonth(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return toISODate(d);
}

/**
 * Simulação, enquanto a conta não escolheu: a menor faixa que comporta os pacientes ativos (a gratuita quando cabe).
 * Numa faixa paga, finge um cartão com cobrança em 12 dias. Com a cobrança real, a faixa vem do servidor.
 */
function initial(activePatients: number): Subscription {
  const plan = PLANS.find((p) => p.maxPatients >= activePatients) ?? PLANS[PLANS.length - 1];
  if (!plan || plan.monthlyPrice === 0) return FREE;
  return { ...FREE, planId: plan.id, method: "cartao", nextChargeAt: addDays(new Date(), 12) };
}

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}:${userId}`;
}

function read(userId: string): Subscription | null {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Subscription>;
      const plan = findPlan(parsed.planId);
      if (plan) return { ...FREE, ...parsed, planId: plan.id, scheduledPlanId: findPlan(parsed.scheduledPlanId)?.id ?? null };
    }
  } catch {
    // JSON inválido ou localStorage bloqueado: recomeça do padrão.
  }
  return null;
}

function getStored(userId: string): Subscription | null {
  if (!stored.has(userId)) stored.set(userId, read(userId));
  return stored.get(userId) ?? null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function write(userId: string, next: Subscription): void {
  stored.set(userId, next);
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Bloqueado: segue só em memória.
  }
  for (const l of listeners) l();
}

/** Escolha guardada da conta logada (`null` enquanto a conta carrega ou sem escolha). */
function useStored(userId: string | null): Subscription | null {
  return useSyncExternalStore(
    subscribe,
    () => (userId ? getStored(userId) : null),
    () => null,
  );
}

/**
 * Assinatura da conta logada: a escolha guardada ou, sem escolha, a faixa que comporta os pacientes ativos.
 * Com a contagem carregada, essa faixa inicial é guardada, para não mudar sozinha depois.
 */
export function useSubscription(): Subscription {
  const userId = useViewer().data?.userId ?? null;
  const { count, isPending } = usePatientUsage();
  const saved = useStored(userId);
  useEffect(() => {
    if (userId && !isPending && getStored(userId) === null) write(userId, initial(count));
  }, [userId, isPending, count]);
  return saved ?? initial(count);
}

/** Ações da simulação sobre a assinatura da conta logada. */
export function useSubscriptionActions() {
  const userId = useViewer().data?.userId ?? null;
  const current = useSubscription();
  const save = (next: Subscription) => {
    if (userId) write(userId, next);
  };
  return {
    /** Pagamento simulado aprovado: a faixa vale na hora e a próxima cobrança fica para daqui a um mês. */
    activatePlan(planId: PlanId, method: PaymentMethod) {
      save({ planId, method, nextChargeAt: nextMonth(), scheduledPlanId: null, overdueSince: null });
    },
    /** Agenda a mudança para uma faixa menor na data da próxima cobrança. */
    schedulePlanChange(planId: PlanId) {
      save({ ...current, scheduledPlanId: planId });
    },
    cancelScheduledChange() {
      save({ ...current, scheduledPlanId: null });
    },
    /** Só da simulação: aplica agora a mudança agendada, como se a data da próxima cobrança tivesse chegado. */
    applyScheduledChange() {
      const plan = findPlan(current.scheduledPlanId);
      if (!plan) return;
      save(plan.monthlyPrice === 0 ? FREE : { ...current, planId: plan.id, nextChargeAt: nextMonth(), scheduledPlanId: null });
    },
    /** Só da simulação: marca ou desmarca a assinatura como em atraso. */
    setOverdue(overdue: boolean) {
      save({ ...current, overdueSince: overdue ? toISODate() : null });
    },
  };
}
