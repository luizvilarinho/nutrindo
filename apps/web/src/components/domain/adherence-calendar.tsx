"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { DayStatus } from "@nutrindo/core";
import { cn } from "@/lib/cn";
import { addDays, fmtDateShort, fmtMonthYear, toISODate } from "@/lib/format";
import { Button } from "../ui/button";
import { DAY_STATUS_LABELS, DayGlyph, DayLegend, WEEKDAY_LETTERS, dayCellClasses } from "./adherence-days";

type Props = {
  /** Estado de adesão de cada dia ("AAAA-MM-DD"), inclusive dos dias vizinhos que completam as semanas. */
  statusOf: (date: string) => DayStatus;
  /** Mês exibido, "AAAA-MM". */
  month: string;
  onMonthChange: (month: string) => void;
  /** Torna os dias clicáveis. */
  onSelectDay?: (date: string) => void;
  selectedDate?: string | null;
  showLegend?: boolean;
};

/** "AAAA-MM" somado de `delta` meses. */
function shiftMonth(month: string, delta: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

/** Mês em que o calendário abre ("AAAA-MM"): o anterior enquanto o mês corrente tem menos de 7 dias decorridos. */
export function initialCalendarMonth(now: Date = new Date()): string {
  const today = toISODate(now);
  return Number(today.slice(8, 10)) < 7 ? shiftMonth(today.slice(0, 7), -1) : today.slice(0, 7);
}

/**
 * Calendário do mês com o estado de adesão de cada dia e navegação entre meses.
 * Completa as semanas com os dias dos meses vizinhos, esmaecidos.
 */
export function AdherenceCalendar({ statusOf, month: monthKey, onMonthChange, onSelectDay, selectedDate, showLegend = true }: Props) {
  const today = toISODate();
  const month = { y: Number(monthKey.slice(0, 4)), m: Number(monthKey.slice(5, 7)) - 1 };
  const first = new Date(month.y, month.m, 1);
  const firstIso = `${month.y}-${String(month.m + 1).padStart(2, "0")}-01`;
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7;
  const trailing = (7 - ((blanks + daysInMonth) % 7)) % 7;
  // Dias dos meses vizinhos: só mostram o estado, sem seleção.
  const outside = (offset: number) => {
    const date = addDays(firstIso, offset - 1);
    const status = statusOf(date);
    const label = `${fmtDateShort(date)}: ${DAY_STATUS_LABELS[status]}`;
    return (
      <li key={date}>
        <span className={cn(dayCellClasses(status, date === today), "opacity-50")} title={label}>
          <span aria-hidden="true">{new Date(month.y, month.m, offset).getDate()}</span>
          <DayGlyph status={status} />
          <span className="sr-only">{label}</span>
        </span>
      </li>
    );
  };
  const isCurrentMonth = monthKey === today.slice(0, 7);
  const title = fmtMonthYear(firstIso);

  const shift = (delta: number) => onMonthChange(shiftMonth(monthKey, delta));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Button variant="icon" aria-label="Mês anterior" onClick={() => shift(-1)}>
          <ChevronLeft aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </Button>
        <h3 className="type-body font-semibold first-letter:uppercase" aria-live="polite">
          {title}
        </h3>
        <Button variant="icon" aria-label="Próximo mês" onClick={() => shift(1)} disabled={isCurrentMonth}>
          <ChevronRight aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-2" aria-hidden="true">
        {WEEKDAY_LETTERS.map((l, i) => (
          <span key={i} className="text-center type-caption text-text-tertiary">
            {l}
          </span>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-2">
        {Array.from({ length: blanks }, (_, i) => outside(i - blanks + 1))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const date = addDays(firstIso, i);
          const status = statusOf(date);
          const isToday = date === today;
          const label = `${fmtDateShort(date)}: ${DAY_STATUS_LABELS[status]}`;
          const cell = dayCellClasses(status, isToday);
          return (
            <li key={date}>
              {onSelectDay && status !== "future" ? (
                <button
                  type="button"
                  onClick={() => onSelectDay(date)}
                  aria-pressed={selectedDate === date}
                  aria-label={label}
                  className={cn(cell, "w-full", selectedDate === date && "ring-2 ring-neutral-800")}
                >
                  <span aria-hidden="true">{i + 1}</span>
                  <DayGlyph status={status} />
                </button>
              ) : (
                <span className={cell} title={label}>
                  <span aria-hidden="true">{i + 1}</span>
                  <DayGlyph status={status} />
                  <span className="sr-only">{label}</span>
                </span>
              )}
            </li>
          );
        })}
        {Array.from({ length: trailing }, (_, i) => outside(daysInMonth + i + 1))}
      </ul>
      {showLegend && <DayLegend off={Array.from({ length: daysInMonth }, (_, i) => addDays(firstIso, i)).some((d) => statusOf(d) === "off")} />}
    </div>
  );
}
