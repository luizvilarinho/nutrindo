// Lista de pacientes do nutricionista: uma linha por paciente, filtros e ordenação.
import { accessStatus, type AccessStatus } from "./access";
import type { Adherence, AttentionEntry, AttentionReason } from "./adherence";
import type { CheckIn, Invite, Patient } from "./domain";
import type { PlanListStatus } from "./plan";
import { matchesText } from "./text";

/** Foco da lista: quem precisa de atenção (por motivo), quem ainda não tem plano publicado ou quem tem valor a receber. */
export type PatientFocus = "todos" | "atencao" | "sem-checkin" | "pouco-registro" | "nao-lido" | "sem-plano" | "a-receber";

export type PatientSort = "nome" | "adesao" | "checkin";

export type PatientListFilter = {
  query?: string;
  situation?: "ativos" | "inativos" | "todos";
  plan?: "todos" | PlanListStatus;
  focus?: PatientFocus;
  access?: "todos" | Exclude<AccessStatus, "inativo">;
  /** `adesao`: menor % de seguidas primeiro; `checkin`: último check-in mais antigo primeiro. */
  sort?: PatientSort;
};

/** O que a lista, o filtro e a lista de atenção leem de cada paciente. */
export type PatientRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  objective: string;
  active: boolean;
  access: AccessStatus;
  invite: Pick<Invite, "token" | "status" | "sentAt" | "expiresAt"> | null;
  listStatus: PlanListStatus;
  /** Plano vigente. */
  currentPlan: { id: string; publishedAt: string | null; firstOpenedAt: string | null } | null;
  hasDraft: boolean;
  lastCheckInAt: string | null;
  adherence7: Adherence;
  attention: { reason: AttentionReason; value: number; since: string | null } | null;
  recentNote: { at: string; note: string } | null;
  /** Falta receber nas contratações abertas. */
  dueCents: number;
};

type PatientFields = Pick<Patient, "id" | "name" | "email" | "phone" | "birthDate" | "objective" | "active" | "invite">;
type PlanFields = { id: string; publishedAt: string | null; firstOpenedAt: string | null };

export function buildPatientRow(input: {
  patient: PatientFields;
  /** Resumo dos planos do paciente (o de `planSummary`). */
  plans: { listStatus: PlanListStatus; current: PlanFields | null; drafts: unknown[] };
  lastCheckIn: Pick<CheckIn, "at"> | null;
  adherence7: Adherence;
  attention: Pick<AttentionEntry<unknown>, "reason" | "value" | "since"> | null;
  recentNote: Pick<CheckIn, "at" | "note"> | null;
  dueCents: number;
}): PatientRow {
  const { patient, plans } = input;
  const inv = patient.invite;
  return {
    id: patient.id,
    name: patient.name,
    email: patient.email,
    phone: patient.phone,
    birthDate: patient.birthDate,
    objective: patient.objective,
    active: patient.active,
    access: accessStatus(patient),
    invite: inv ? { token: inv.token, status: inv.status, sentAt: inv.sentAt, expiresAt: inv.expiresAt } : null,
    listStatus: plans.listStatus,
    currentPlan: plans.current ? { id: plans.current.id, publishedAt: plans.current.publishedAt, firstOpenedAt: plans.current.firstOpenedAt } : null,
    hasDraft: plans.drafts.length > 0,
    lastCheckInAt: input.lastCheckIn?.at ?? null,
    adherence7: input.adherence7,
    attention: input.attention ? { reason: input.attention.reason, value: input.attention.value, since: input.attention.since } : null,
    recentNote: input.recentNote ? { at: input.recentNote.at, note: input.recentNote.note } : null,
    dueCents: input.dueCents,
  };
}

/** Filtros da lista (busca, situação, plano, foco e acesso). */
export function filterPatientRows<R extends PatientRow>(rows: R[], filter: PatientListFilter = {}): R[] {
  const { query = "", situation = "ativos", plan = "todos", focus = "todos", access = "todos" } = filter;
  return rows
    .filter((r) => (situation === "todos" ? true : situation === "ativos" ? r.active : !r.active))
    .filter((r) => matchesText(r.name, query))
    .filter((r) => {
      if (plan === "todos") return true;
      if (plan === "publicado") return r.currentPlan !== null;
      if (plan === "rascunho") return r.hasDraft;
      if (plan === "nao-lido") return r.currentPlan !== null && !r.currentPlan.firstOpenedAt;
      return r.currentPlan === null && !r.hasDraft;
    })
    .filter((r) => {
      if (focus === "todos") return true;
      if (focus === "sem-plano") return r.currentPlan === null;
      if (focus === "a-receber") return r.dueCents > 0;
      const reason = r.attention?.reason;
      return focus === "atencao" ? reason !== undefined : reason === focus;
    })
    .filter((r) => access === "todos" || r.access === access);
}

/** Ordena por uma chave; `null` vai para o fim; empate por nome. */
function sortByKey<R extends PatientRow, T extends string | number>(list: R[], key: (r: R) => T | null): R[] {
  const keys = new Map(list.map((r) => [r.id, key(r)]));
  return list.sort((a, b) => {
    const x = keys.get(a.id) ?? null;
    const y = keys.get(b.id) ?? null;
    if (x === null || y === null) return x === y ? a.name.localeCompare(b.name, "pt-BR") : x === null ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : 0) || a.name.localeCompare(b.name, "pt-BR");
  });
}

/** Ordena a lista (muda e devolve o próprio array). */
export function sortPatientRows<R extends PatientRow>(rows: R[], sort: PatientSort = "nome"): R[] {
  if (sort === "adesao") return sortByKey(rows, (r) => r.adherence7.followedPct);
  // Sem check-in, conta desde a publicação do plano vigente; sem plano, vai para o fim.
  if (sort === "checkin") return sortByKey(rows, (r) => r.lastCheckInAt ?? r.currentPlan?.publishedAt ?? null);
  return rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
