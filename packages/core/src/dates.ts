// Datas de calendário com fuso explícito. "AAAA-MM-DD" é sempre uma data sem hora;
// a conta de dias é feita em UTC para não depender do fuso de quem roda o código.

/** Fuso das regras do app (hoje, virada do dia, adesão, check-in). */
export const APP_TIME_ZONE = "America/Sao_Paulo";

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;

function zonedParts(date: Date, tz: string): Record<"year" | "month" | "day" | "hour" | "minute", string> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "00";
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

/** Instante → "AAAA-MM-DD" no fuso. */
export function toISODateIn(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Instante → "AAAA-MM" no fuso. */
export function toMonthIn(date: Date, tz: string): string {
  return toISODateIn(date, tz).slice(0, 7);
}

/** Instante → "HH:MM" no fuso. */
export function timeIn(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${p.hour}:${p.minute}`;
}

/** "Hoje" no fuso. */
export function todayIn(tz: string, now: Date): string {
  return toISODateIn(now, tz);
}

function utcDay(isoDate: string): number {
  const m = ISO_DATE.exec(isoDate);
  if (!m) throw new RangeError(`Data inválida: ${isoDate}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fromUtcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Soma dias a uma data "AAAA-MM-DD". */
export function addDays(isoDate: string, n: number): string {
  return fromUtcDay(utcDay(isoDate) + n * DAY_MS);
}

/** Dias de calendário entre duas datas (b − a). */
export function daysBetween(isoA: string, isoB: string): number {
  return Math.round((utcDay(isoB) - utcDay(isoA)) / DAY_MS);
}

/** Dia da semana de uma data "AAAA-MM-DD": 0 = segunda … 6 = domingo. */
export function weekdayIndex(isoDate: string): number {
  return (new Date(utcDay(isoDate)).getUTCDay() + 6) % 7;
}

/** Idade em anos completos no dia de hoje (no fuso), ou null sem data. */
export function ageFromBirth(birth: string | null | undefined, now: Date, tz: string): number | null {
  if (!birth) return null;
  if (!ISO_DATE.test(birth)) return null;
  const today = todayIn(tz, now);
  let age = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  // "MM-DD" de hoje antes do aniversário: ainda não completou o ano.
  if (today.slice(5) < birth.slice(5)) age -= 1;
  return age;
}

/** Todos os dias do mês "AAAA-MM", em ordem. */
export function monthDays(month: string): string[] {
  const m = ISO_MONTH.exec(month);
  if (!m) throw new RangeError(`Mês inválido: ${month}`);
  const first = `${m[1]}-${m[2]}-01`;
  const count = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => addDays(first, i));
}

/** Soma meses a "AAAA-MM". */
export function addMonths(month: string, n: number): string {
  const m = ISO_MONTH.exec(month);
  if (!m) throw new RangeError(`Mês inválido: ${month}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + n, 1)).toISOString().slice(0, 7);
}
