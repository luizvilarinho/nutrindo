// Formatação em pt-BR. Datas "AAAA-MM-DD" são lidas como data local (sem fuso).

const DASH = "—";
const DAY_MS = 24 * 60 * 60 * 1000;

export type DateInput = string | Date;

/** Converte ISO ou "AAAA-MM-DD" em Date local. */
export function parseDate(value: DateInput): Date {
  if (value instanceof Date) return value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(value);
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
  const d = parseDate(value);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(d);
  return `${capitalize(weekday)}, ${fmtDayMonth(d)}`;
}

/** "1 de dezembro". */
export function fmtDayMonth(value: DateInput): string {
  const d = parseDate(value);
  const month = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(d);
  return `${d.getDate()} de ${month}`;
}

/** "março de 2026". */
export function fmtMonthYear(value: DateInput): string {
  const d = parseDate(value);
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(d);
}

/** "18/11". */
export function fmtDateShort(value: DateInput): string {
  const d = parseDate(value);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "25/11/2026". */
export function fmtDateFull(value: DateInput): string {
  const d = parseDate(value);
  return `${fmtDateShort(d)}/${d.getFullYear()}`;
}

/** "12:48". */
export function fmtTime(value: DateInput): string {
  const d = parseDate(value);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "Hoje, 12:48", "Ontem, 21:05" ou "29/11". */
export function fmtRelative(value: DateInput, now: Date = new Date()): string {
  const days = daysBetween(parseDate(value), now);
  if (days === 0) return `Hoje, ${fmtTime(value)}`;
  if (days === 1) return `Ontem, ${fmtTime(value)}`;
  return fmtDateShort(value);
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Dias de calendário entre duas datas (b − a). */
export function daysBetween(a: DateInput, b: DateInput): number {
  return Math.round((startOfDay(parseDate(b)) - startOfDay(parseDate(a))) / DAY_MS);
}

/** Dias de calendário desde a data até hoje. */
export function daysSince(value: DateInput, now: Date = new Date()): number {
  return daysBetween(value, now);
}

export function ageFromBirth(value: string | null | undefined, now: Date = new Date()): number | null {
  if (!value) return null;
  const b = parseDate(value);
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age -= 1;
  return age;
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
  const h = now.getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

/** Date → "AAAA-MM-DD" (data local). */
export function toISODate(value: DateInput = new Date()): string {
  const d = parseDate(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Soma dias a uma data e devolve "AAAA-MM-DD". */
export function addDays(value: DateInput, days: number): string {
  const d = parseDate(value);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

/** "marina@exemplo.com" → "m•••@exemplo.com". */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.charAt(0)}•••@${domain}`;
}

/** Só os dígitos de um telefone formatado como "(11) 98765-4321". */
export function fmtPhone(phone: string | null | undefined): string {
  if (!phone) return DASH;
  const d = phone.replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return phone;
}
