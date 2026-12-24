// Check-ins e adesão. "Hoje", a virada do dia e os horários usam o fuso recebido (APP_TIME_ZONE no app).
import { addDays, daysBetween, timeIn, toISODateIn, todayIn } from "./dates";
import type { CheckIn, InviteStatus, Patient, Plan } from "./domain";

/** Dias de calendário (no fuso) entre o instante e hoje. */
function daysSince(iso: string, now: Date, tz: string): number {
  return daysBetween(toISODateIn(new Date(iso), tz), todayIn(tz, now));
}

/** Primeira publicação de um plano do paciente (ISO com hora), ou null se nunca publicou. */
export function firstPublishedAt(plans: { publishedAt: string | null }[]): string | null {
  let first: string | null = null;
  for (const p of plans) {
    if (p.publishedAt && (first === null || p.publishedAt < first)) first = p.publishedAt;
  }
  return first;
}

export type Adherence = {
  /** Primeiro dia contado: o início do período ou, se for depois, o dia da primeira publicação. */
  since: string;
  /** O período começa na primeira publicação, e não no início dos `days` dias. */
  sinceFirstPlan: boolean;
  /** Dias contados, de `since` até hoje: os que têm dieta ou algum registro. */
  totalDays: number;
  daysWithCheckIn: number;
  /** Refeições previstas: as do plano vigente em cada dia desde a publicação (hoje, só as que já passaram). */
  expected: number;
  /** Refeições registradas no período. */
  checkIns: number;
  followed: number;
  partial: number;
  missed: number;
  /** Registro: registradas ÷ previstas (até 100%); null sem refeições previstas. */
  coverage: number | null;
  /** Seguidas: (segui + 0,5 × em parte) ÷ registradas; null sem registro. */
  followedPct: number | null;
};

export type AdherenceInput = {
  /** Check-ins do paciente (qualquer data). */
  checkIns: Pick<CheckIn, "date" | "status">[];
  /** Primeira publicação de um plano do paciente. */
  firstPublishedAt: string | null;
  /** Horários ("HH:MM") das refeições da dieta daquele dia; vazio sem plano vigente ou sem dieta. */
  mealTimesOf: (date: string) => string[];
  /** false: dia da semana sem dieta no plano vigente. */
  hasDietOn: (date: string) => boolean;
  days: number;
  now: Date;
  tz: string;
};

/** Adesão nos últimos `days` dias (incluindo hoje), contando só a partir da primeira publicação. */
export function adherence(input: AdherenceInput): Adherence {
  const { days, now, tz } = input;
  const today = todayIn(tz, now);
  const from = addDays(today, -(days - 1));
  const firstAt = input.firstPublishedAt;
  const start = firstAt ? toISODateIn(new Date(firstAt), tz) : null;
  const since = start && start > from ? start : from;
  const dates = Array.from({ length: daysBetween(since, today) + 1 }, (_, i) => addDays(since, i));

  let expected = 0;
  if (firstAt) {
    const publishedHM = timeIn(new Date(firstAt), tz);
    const nowHM = timeIn(now, tz);
    for (const date of dates) {
      expected += input.mealTimesOf(date).filter((t) => (date !== start || t >= publishedHM) && (date !== today || t <= nowHM)).length;
    }
  }

  const list = input.checkIns.filter((c) => c.date >= since && c.date <= today);
  const datesWithCheckIn = new Set(list.map((c) => c.date));
  const followed = list.filter((c) => c.status === "segui").length;
  const partial = list.filter((c) => c.status === "parcial").length;
  const missed = list.filter((c) => c.status === "nao").length;
  return {
    since,
    sinceFirstPlan: since > from,
    totalDays: dates.filter((d) => input.hasDietOn(d) || datesWithCheckIn.has(d)).length,
    daysWithCheckIn: datesWithCheckIn.size,
    expected,
    checkIns: list.length,
    followed,
    partial,
    missed,
    coverage: expected ? Math.min(100, (list.length / expected) * 100) : null,
    followedPct: list.length ? ((followed + 0.5 * partial) / list.length) * 100 : null,
  };
}

/** Observação mais recente nos últimos `days` dias (incluindo hoje), ou null. */
export function recentNote<C extends Pick<CheckIn, "date" | "note" | "at">>(checkIns: C[], days: number, now: Date, tz: string): C | null {
  const from = addDays(todayIn(tz, now), -(days - 1));
  return [...checkIns].sort((a, b) => b.at.localeCompare(a.at)).find((c) => c.date >= from && c.note.trim() !== "") ?? null;
}

export type DayStatus = "ok" | "part" | "miss" | "empty" | "off" | "future" | "before";

/**
 * ok: tudo seguido; miss: nada seguido e algum "não segui"; part: demais com check-in.
 * off: dia da semana sem dieta e sem registro.
 * before: dia sem registro antes da primeira publicação (neutro, não conta como "sem registro").
 */
export function dayStatus(input: {
  date: string;
  /** Check-ins do paciente nesse dia. */
  checkIns: Pick<CheckIn, "status">[];
  firstPublishedAt: string | null;
  /** false: dia da semana sem dieta no plano vigente. */
  hasDiet?: boolean;
  now: Date;
  tz: string;
}): DayStatus {
  const { date, checkIns: list, firstPublishedAt: firstAt, hasDiet = true, now, tz } = input;
  if (date > todayIn(tz, now)) return "future";
  if (list.length === 0) {
    if (!firstAt || date < toISODateIn(new Date(firstAt), tz)) return "before";
    return hasDiet ? "empty" : "off";
  }
  if (list.every((c) => c.status === "segui")) return "ok";
  if (!list.some((c) => c.status === "segui") && list.some((c) => c.status === "nao")) return "miss";
  return "part";
}

export type AttentionReason = "sem-checkin" | "pouco-registro" | "adesao-baixa" | "nao-lido" | "convite-pendente" | "convite-expirado";

export type AttentionEntry<P = Patient> = {
  patient: P;
  reason: AttentionReason;
  /** Dias sem check-in, % de registro, % de seguidas ou dias desde a publicação/convite. */
  value: number;
  /** Data de referência (último check-in, publicação ou convite). */
  since: string | null;
};

/** O que a lista de atenção precisa saber de cada paciente. */
export type AttentionInput<P = Patient> = {
  patient: P;
  active: boolean;
  /** Plano vigente. */
  current: { publishedAt: string | null; firstOpenedAt: string | null } | null;
  lastCheckInAt: string | null;
  adherence7: Adherence;
  firstPublishedAt: string | null;
  /** false: dia da semana sem dieta (não conta como dia sem check-in). Ausente: todos os dias têm. */
  hasDietOn?: (date: string) => boolean;
  invite: { status: InviteStatus; sentAt: string } | null;
};

const REASON_ORDER: AttentionReason[] = ["sem-checkin", "pouco-registro", "adesao-baixa", "nao-lido", "convite-pendente", "convite-expirado"];

/** Quem precisa de atenção, um motivo por paciente, na ordem dos motivos. */
export function attentionList<P>(inputs: AttentionInput<P>[], options: { inactivityDays: number; now: Date; tz: string }): AttentionEntry<P>[] {
  const { inactivityDays, now, tz } = options;
  const out: AttentionEntry<P>[] = [];
  for (const x of inputs) {
    if (!x.active) continue;
    const { patient, current } = x;
    if (current?.firstOpenedAt) {
      const ref = x.lastCheckInAt ?? current.firstOpenedAt;
      const days = daysSince(ref, now, tz);
      const hasDietOn = x.hasDietOn ?? (() => true);
      const today = todayIn(tz, now);
      // Folga da dieta não é falta de registro: só os dias com dieta contam para o limite.
      let dietDays = 0;
      for (let i = 0; i < days && dietDays < inactivityDays; i++) if (hasDietOn(addDays(today, -i))) dietDays += 1;
      if (dietDays >= inactivityDays) {
        out.push({ patient, reason: "sem-checkin", value: days, since: x.lastCheckInAt });
        continue;
      }
      const a = x.adherence7;
      if (a.coverage !== null && a.coverage < 40 && x.firstPublishedAt && daysSince(x.firstPublishedAt, now, tz) >= 3) {
        out.push({ patient, reason: "pouco-registro", value: a.coverage, since: null });
        continue;
      }
      if (a.followedPct !== null && a.followedPct < 50) {
        out.push({ patient, reason: "adesao-baixa", value: a.followedPct, since: null });
        continue;
      }
    }
    if (current && !current.firstOpenedAt && current.publishedAt && daysSince(current.publishedAt, now, tz) > 2) {
      out.push({ patient, reason: "nao-lido", value: daysSince(current.publishedAt, now, tz), since: current.publishedAt });
      continue;
    }
    const inv = x.invite;
    if (inv?.status === "pendente") out.push({ patient, reason: "convite-pendente", value: daysSince(inv.sentAt, now, tz), since: inv.sentAt });
    else if (inv?.status === "expirado") out.push({ patient, reason: "convite-expirado", value: daysSince(inv.sentAt, now, tz), since: inv.sentAt });
  }
  return out.sort((a, b) => REASON_ORDER.indexOf(a.reason) - REASON_ORDER.indexOf(b.reason) || b.value - a.value);
}

export type ActivityEntry<P = Patient, Pl = Plan> =
  | { kind: "checkin"; at: string; patient: P; checkIn: CheckIn }
  | { kind: "leitura"; at: string; patient: P; plan: Pl };

/** Check-ins e leituras de plano de hoje (no fuso), mais recentes primeiro. */
export function todayActivity<P, Pl extends { patientId: string; firstOpenedAt: string | null }>(input: {
  checkIns: CheckIn[];
  plans: Pl[];
  patients: Map<string, P>;
  now: Date;
  tz: string;
}): ActivityEntry<P, Pl>[] {
  const today = todayIn(input.tz, input.now);
  const out: ActivityEntry<P, Pl>[] = [];
  for (const c of input.checkIns) {
    if (c.date !== today) continue;
    const patient = input.patients.get(c.patientId);
    if (patient) out.push({ kind: "checkin", at: c.at, patient, checkIn: c });
  }
  for (const plan of input.plans) {
    if (!plan.firstOpenedAt || toISODateIn(new Date(plan.firstOpenedAt), input.tz) !== today) continue;
    const patient = input.patients.get(plan.patientId);
    if (patient) out.push({ kind: "leitura", at: plan.firstOpenedAt, patient, plan });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
