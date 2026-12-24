// Formatação em pt-BR, com datas e horas no fuso do app (America/Sao_Paulo).
// Datas "AAAA-MM-DD" são datas de calendário (sem hora); as contas de dias ficam em @nutrindo/core.
import {
  APP_TIME_ZONE,
  addDays as addDaysIso,
  ageFromBirth as ageFromBirthIn,
  daysBetween as daysBetweenIso,
  toISODateIn,
} from "@nutrindo/core";

const DASH = "—";
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type DateInput = string | Date;

/** Converte ISO ou "AAAA-MM-DD" em Date local. Use só para ler o dia da semana e o dia do mês de uma data "AAAA-MM-DD". */
export function parseDate(value: DateInput): Date {
  if (value instanceof Date) return value;
  const m = ISO_DATE.exec(value);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(value);
}

/** Instante a exibir: "AAAA-MM-DD" vira o meio-dia UTC do dia, que é o mesmo dia em São Paulo. */
function instant(value: DateInput): Date {
  if (value instanceof Date) return value;
  return ISO_DATE.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
}

function fmtDate(value: DateInput, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: APP_TIME_ZONE, ...options }).format(instant(value));
}

/** Partes da data e da hora em São Paulo. */
function zoned(value: DateInput): { y: string; m: string; d: string; hh: string; mm: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant(value));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "00";
  return { y: get("year"), m: get("month"), d: get("day"), hh: get("hour"), mm: get("minute") };
}

export function fmtNumber(n: number, decimals = 0): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

/** "1.564 kcal" ou "—". */
export function fmtKcal(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return DASH;
  return `${fmtNumber(Math.round(n))} kcal`;
}

/** "1.450 a 1.790 kcal"; iguais: "1.450 kcal". */
export function fmtKcalRange(min: number, max: number): string {
  return Math.round(min) === Math.round(max) ? fmtKcal(min) : `${fmtNumber(Math.round(min))} a ${fmtKcal(max)}`;
}

/** Energia de um plano na lista: "1.564 kcal (parcial)" ou "1.450 a 1.790 kcal · 2 dietas". */
export function planKcalText(p: { kcal: number; kcalMax: number; kcalPartial: boolean; dayCount: number }): string {
  return `${fmtKcalRange(p.kcal, p.kcalMax)}${p.kcalPartial ? " (parcial)" : ""}${p.dayCount > 1 ? ` · ${p.dayCount} dietas` : ""}`;
}

/** "12,5 g", "150 g" (até `decimals` casas) ou "—". */
export function fmtGrams(n: number | null | undefined, decimals = 1): string {
  if (n == null || Number.isNaN(n)) return DASH;
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: decimals }).format(n)} g`;
}

/** Valor de nutriente em tabela: "4,0" ou "—". */
export function fmtNutrient(n: number | null | undefined, decimals = 1): string {
  if (n == null || Number.isNaN(n)) return DASH;
  return fmtNumber(n, decimals);
}

/** Quantidade livre (1, 1,5, 2): até 2 casas, sem zeros à direita. */
export function fmtQuantity(n: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n);
}

/** "72%" ou "—". */
export function fmtPercent(n: number | null | undefined, decimals = 0): string {
  if (n == null || Number.isNaN(n)) return DASH;
  return `${fmtNumber(n, decimals)}%`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Terça-feira, 1 de dezembro". */
export function fmtDateLong(value: DateInput = new Date()): string {
  return `${capitalize(fmtDate(value, { weekday: "long" }))}, ${fmtDayMonth(value)}`;
}

/** "1 de dezembro". */
export function fmtDayMonth(value: DateInput): string {
  return `${Number(zoned(value).d)} de ${fmtDate(value, { month: "long" })}`;
}

/** "março de 2026". */
export function fmtMonthYear(value: DateInput): string {
  return fmtDate(value, { month: "long", year: "numeric" });
}

/** "18/11". */
export function fmtDateShort(value: DateInput): string {
  const { d, m } = zoned(value);
  return `${d}/${m}`;
}

/** "25/11/2026". */
export function fmtDateFull(value: DateInput): string {
  return `${fmtDateShort(value)}/${zoned(value).y}`;
}

/** "12:48". */
export function fmtTime(value: DateInput): string {
  const { hh, mm } = zoned(value);
  return `${hh}:${mm}`;
}

/** "Hoje, 12:48", "Ontem, 21:05" ou "29/11". */
export function fmtRelative(value: DateInput, now: Date = new Date()): string {
  const days = daysBetween(value, now);
  if (days === 0) return `Hoje, ${fmtTime(value)}`;
  if (days === 1) return `Ontem, ${fmtTime(value)}`;
  return fmtDateShort(value);
}

/** Dias de calendário (em São Paulo) entre duas datas (b − a). */
export function daysBetween(a: DateInput, b: DateInput): number {
  return daysBetweenIso(toISODate(a), toISODate(b));
}

/** Dias de calendário desde a data até hoje. */
export function daysSince(value: DateInput, now: Date = new Date()): number {
  return daysBetween(value, now);
}

export function ageFromBirth(value: string | null | undefined, now: Date = new Date()): number | null {
  return ageFromBirthIn(value, now, APP_TIME_ZONE);
}

/** "Marina Costa" → "Marina" (ignora espaços no início). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** "1 paciente", "3 pacientes" (número formatado). */
export function plural(n: number, one: string, many: string): string {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

/** "Marina Costa" → "MC". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter((p) => p.length > 2 || /^[A-ZÀ-Ú]/.test(p));
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export function greeting(now: Date = new Date()): string {
  const h = Number(zoned(now).hh);
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

/** Date ou ISO → "AAAA-MM-DD" em São Paulo ("AAAA-MM-DD" volta igual). */
export function toISODate(value: DateInput = new Date()): string {
  if (typeof value === "string" && ISO_DATE.test(value)) return value;
  return toISODateIn(instant(value), APP_TIME_ZONE);
}

/** Soma dias a uma data e devolve "AAAA-MM-DD". */
export function addDays(value: DateInput, days: number): string {
  return addDaysIso(toISODate(value), days);
}

export { maskEmail } from "@nutrindo/core";

/** Só os dígitos de um telefone formatado como "(11) 98765-4321". */
export function fmtPhone(phone: string | null | undefined): string {
  if (!phone) return DASH;
  const d = phone.replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return phone;
}
