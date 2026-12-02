"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { addDays, fmtDateShort, fmtMonthYear, toISODate } from "@/lib/format";
import { dayStatus } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import { Button } from "../ui/button";
import { DAY_STATUS_LABELS, DayGlyph, DayLegend, WEEKDAY_LETTERS, dayCellClasses } from "./adherence-days";

type Props = {
  patientId: string;
  /** Torna os dias clicáveis. */
  onSelectDay?: (date: string) => void;
  selectedDate?: string | null;
  showLegend?: boolean;
};

/** Mês em que o calendário abre: o anterior enquanto o mês corrente tem menos de 7 dias decorridos. */
function initialMonth(now: Date): { y: number; m: number } {
  const d = now.getDate() < 7 ? new Date(now.getFullYear(), now.getMonth() - 1, 1) : now;
  return { y: d.getFullYear(), m: d.getMonth() };
}

/**
 * Calendário do mês com o estado de adesão de cada dia e navegação entre meses.
 * Completa as semanas com os dias dos meses vizinhos, esmaecidos.
 */
export function AdherenceCalendar({ patientId, onSelectDay, selectedDate, showLegend = true }: Props) {
  const db = useDb();
  const now = new Date();
  const today = toISODate(now);
  const [month, setMonth] = useState(() => initialMonth(now));
  const first = new Date(month.y, month.m, 1);
  const firstIso = `${month.y}-${String(month.m + 1).padStart(2, "0")}-01`;
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7;
  const trailing = (7 - ((blanks + daysInMonth) % 7)) % 7;
  // Dias dos meses vizinhos: só mostram o estado, sem seleção.
  const outside = (offset: number) => {
    const date = addDays(firstIso, offset - 1);
    const status = dayStatus(db, patientId, date);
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
  const isCurrentMonth = month.y === now.getFullYear() && month.m === now.getMonth();
  const title = fmtMonthYear(firstIso);

  const shift = (delta: number) =>
    setMonth(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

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
          const status = dayStatus(db, patientId, date);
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
      {showLegend && <DayLegend />}
    </div>
  );
}
