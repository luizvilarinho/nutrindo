// Números do mês do consultório, somando todos os pacientes. São sempre calculados a partir dos lançamentos
// não anulados (quem chama traz só esses); nada é gravado, e o mês não é travado.
import type { CarePaymentKind, CarePaymentMethod, CareSessionResult } from "./care";
import { APP_TIME_ZONE, toMonthIn } from "./dates";

/** Linha da lista de recebimentos. O valor é sempre positivo; a devolução se distingue por `kind`. */
export type MonthPayment = {
  id: string;
  date: string;
  patientId: string;
  patientName: string;
  kind: CarePaymentKind;
  method: CarePaymentMethod;
  amountCents: number;
};

export type MonthSession = { date: string; patientId: string; result: CareSessionResult };

export type MonthSummary = {
  /** Pagamentos menos devoluções; pode ser negativo. */
  receivedCents: number;
  paidCents: number;
  refundedCents: number;
  sessionsDone: number;
  sessionsMissed: number;
  /** Pacientes distintos com consulta realizada. */
  patientsSeen: number;
  /** No máximo um por paciente: publicar de novo para corrigir não conta outra vez. */
  plansPublished: number;
  newPatients: number;
};

/** O que a tela do mês recebe da API. */
export type MonthOverview = {
  hasPatients: boolean;
  summary: MonthSummary;
  payments: MonthPayment[];
  /** Foto de hoje: só no mês atual. */
  dueToday: { cents: number; patients: number } | null;
};

/** Números do mês "AAAA-MM". As linhas podem trazer dias vizinhos: só contam as do mês em São Paulo. */
export function monthSummary(
  month: string,
  rows: {
    payments: Pick<MonthPayment, "date" | "kind" | "amountCents">[];
    sessions: MonthSession[];
    plans: { patientId: string; publishedAt: Date | null }[];
    patients: { createdAt: Date }[];
  },
): MonthSummary {
  const onMonth = (r: { date: string }) => r.date.slice(0, 7) === month;
  const inMonth = (at: Date | null) => at !== null && toMonthIn(at, APP_TIME_ZONE) === month;
  const payments = rows.payments.filter(onMonth);
  const total = (kind: CarePaymentKind) => payments.filter((p) => p.kind === kind).reduce((sum, p) => sum + p.amountCents, 0);
  const paidCents = total("pagamento");
  const refundedCents = total("devolucao");
  const sessions = rows.sessions.filter(onMonth);
  const done = sessions.filter((s) => s.result === "realizada");
  return {
    receivedCents: paidCents - refundedCents,
    paidCents,
    refundedCents,
    sessionsDone: done.length,
    sessionsMissed: sessions.length - done.length,
    patientsSeen: new Set(done.map((s) => s.patientId)).size,
    plansPublished: new Set(rows.plans.filter((p) => inMonth(p.publishedAt)).map((p) => p.patientId)).size,
    newPatients: rows.patients.filter((p) => inMonth(p.createdAt)).length,
  };
}
