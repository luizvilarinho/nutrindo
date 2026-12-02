// Assinatura simulada: a faixa escolhida fica só neste navegador, fora do store de pacientes.
// Ponto único de leitura (`useSubscription`) e de escrita (as funções abaixo); o backend troca este arquivo.
import { useSyncExternalStore } from "react";
import { addDays, toISODate } from "@/lib/format";
import { findPlan, type PaymentMethod, type PlanId } from "./plans";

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

const STORAGE_KEY = "nutrindo:assinatura-simulada:v1";

const FREE: Subscription = { planId: "inicial", method: null, nextChargeAt: null, scheduledPlanId: null, overdueSince: null };

let state: Subscription | null = null;
const listeners = new Set<() => void>();

function nextMonth(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return toISODate(d);
}

/**
 * Simulação: começa na faixa Essencial, para a conta de teste do seed (46 pacientes ativos) caber no limite.
 * Com a cobrança real, uma conta nova começa na faixa gratuita e a faixa vem do servidor, por conta.
 */
function initial(): Subscription {
  return { ...FREE, planId: "essencial", method: "cartao", nextChargeAt: addDays(new Date(), 12) };
}

function read(): Subscription {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Subscription>;
      const plan = findPlan(parsed.planId);
      if (plan) return { ...FREE, ...parsed, planId: plan.id, scheduledPlanId: findPlan(parsed.scheduledPlanId)?.id ?? null };
    }
  } catch {
    // JSON inválido ou localStorage bloqueado: recomeça do padrão.
  }
  return initial();
}

function getSnapshot(): Subscription {
  state ??= read();
  return state;
}

function getServerSnapshot(): Subscription {
  return FREE;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function write(next: Subscription): void {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Bloqueado: segue só em memória.
  }
  for (const l of listeners) l();
}

export function useSubscription(): Subscription {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Pagamento simulado aprovado: a faixa vale na hora e a próxima cobrança fica para daqui a um mês. */
export function activatePlan(planId: PlanId, method: PaymentMethod): void {
  write({ planId, method, nextChargeAt: nextMonth(), scheduledPlanId: null, overdueSince: null });
}

/** Agenda a mudança para uma faixa menor na data da próxima cobrança. */
export function schedulePlanChange(planId: PlanId): void {
  write({ ...getSnapshot(), scheduledPlanId: planId });
}

export function cancelScheduledChange(): void {
  write({ ...getSnapshot(), scheduledPlanId: null });
}

/** Só da simulação: aplica agora a mudança agendada, como se a data da próxima cobrança tivesse chegado. */
export function applyScheduledChange(): void {
  const current = getSnapshot();
  const plan = findPlan(current.scheduledPlanId);
  if (!plan) return;
  write(plan.monthlyPrice === 0 ? FREE : { ...current, planId: plan.id, nextChargeAt: nextMonth(), scheduledPlanId: null });
}

/** Só da simulação: marca ou desmarca a assinatura como em atraso. */
export function setOverdue(overdue: boolean): void {
  write({ ...getSnapshot(), overdueSince: overdue ? toISODate() : null });
}
