"use client";

import { Check, Dot, Minus, Slash } from "lucide-react";
import { cn } from "@/lib/cn";
import { addDays, fmtDateShort, parseDate, toISODate } from "@/lib/format";
import type { DayStatus } from "@nutrindo/core";

export const WEEKDAY_LETTERS = ["S", "T", "Q", "Q", "S", "S", "D"];
const WEEKDAY_SHORT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export const DAY_STATUS_LABELS: Record<DayStatus, string> = {
  ok: "seguiu",
  part: "em parte",
  miss: "não seguiu",
  empty: "sem registro",
  future: "ainda não chegou",
  before: "antes do plano",
  off: "sem dieta neste dia",
};

function stateClasses(status: DayStatus): string {
  return cn(
    status === "ok" && "bg-green-100 text-green-800",
    status === "part" && "bg-peach-100 text-peach-800",
    status === "miss" && "bg-neutral-100 text-text-secondary",
    status === "empty" && "border border-dashed border-neutral-300 text-text-tertiary",
    (status === "future" || status === "before" || status === "off") && "text-text-tertiary",
  );
}

/** Classes da célula de dia por estado (grade da semana e calendário). */
export function dayCellClasses(status: DayStatus, isToday: boolean): string {
  return cn(
    "flex h-10 flex-col items-center justify-center rounded-sm type-caption leading-none tabular-nums",
    stateClasses(status),
    isToday && "outline-2 outline-offset-2 outline-primary",
  );
}

const GLYPHS: Partial<Record<DayStatus, typeof Check>> = { ok: Check, part: Minus, miss: Dot, off: Slash };

/** Glifo do estado (✓ seguiu, – em parte, · não seguiu, / sem dieta), para o status não depender só da cor. */
export function DayGlyph({ status }: { status: DayStatus }) {
  const Icon = GLYPHS[status];
  return Icon ? <Icon aria-hidden="true" className="size-3 shrink-0" strokeWidth={status === "miss" ? 4 : 2.5} /> : null;
}

/** Segunda-feira da semana da data. */
export function mondayOf(date: string): string {
  const d = parseDate(date);
  const offset = (d.getDay() + 6) % 7;
  return addDays(date, -offset);
}

/** `off`: inclui "Sem dieta" (só quando algum dia mostrado é assim). */
export function DayLegend({ off = false, className }: { off?: boolean; className?: string }) {
  const items: [DayStatus, string][] = [
    ["ok", "Seguiu"],
    ["part", "Em parte"],
    ["miss", "Não seguiu"],
    ["empty", "Sem registro"],
    ...(off ? [["off", "Sem dieta"] as [DayStatus, string]] : []),
  ];
  return (
    <ul className={cn("flex flex-wrap gap-4 type-caption text-text-secondary", className)}>
      {items.map(([s, label]) => (
        <li key={s} className="flex items-center gap-2">
          <span aria-hidden="true" className={cn("grid size-4 place-items-center rounded-sm", stateClasses(s))}>
            <DayGlyph status={s} />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}

type Props = {
  /** Estado de adesão de cada dia ("AAAA-MM-DD"). */
  statusOf: (date: string) => DayStatus;
  /** Semana atual (1) ou as duas últimas (2). */
  weeks?: 1 | 2;
  showLegend?: boolean;
};

/** Grade da semana (segunda a domingo) com o estado de adesão de cada dia. */
export function AdherenceDays({ statusOf, weeks = 1, showLegend = false }: Props) {
  const today = toISODate();
  const start = addDays(mondayOf(today), -7 * (weeks - 1));
  const days = Array.from({ length: 7 * weeks }, (_, i) => addDays(start, i));
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-2" aria-hidden="true">
        {WEEKDAY_LETTERS.map((l, i) => (
          <span key={i} className="text-center type-caption text-text-tertiary">
            {l}
          </span>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-2">
        {days.map((date, i) => {
          const status = statusOf(date);
          const isToday = date === today;
          const label = `${WEEKDAY_SHORT[i % 7]} ${fmtDateShort(date)}: ${isToday && status === "empty" ? "hoje, sem registro ainda" : DAY_STATUS_LABELS[status]}`;
          return (
            <li key={date} className={dayCellClasses(status, isToday)} title={label}>
              <span aria-hidden="true">{parseDate(date).getDate()}</span>
              <DayGlyph status={status} />
              <span className="sr-only">{label}</span>
            </li>
          );
        })}
      </ul>
      {showLegend && <DayLegend off={days.some((d) => statusOf(d) === "off")} className="pt-2" />}
    </div>
  );
}
