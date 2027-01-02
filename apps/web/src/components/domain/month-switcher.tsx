"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { addMonths, MIN_MONTH } from "@nutrindo/core";
import { cn } from "@/lib/cn";
import { fmtMonthYear, toISODate } from "@/lib/format";
import { Button } from "../ui/button";

type Props = {
  /** Mês exibido, "AAAA-MM". */
  month: string;
  onMonthChange: (month: string) => void;
  /** Nível do título, conforme a tela. */
  heading: "h2" | "h3";
  className?: string;
};

/**
 * Nome do mês entre as setas de mês anterior e próximo; não passa do mês atual.
 * No limite, a seta usa `aria-disabled`: com `disabled`, ela perderia o foco do teclado ao chegar lá.
 */
export function MonthSwitcher({ month, onMonthChange, heading: Heading, className }: Props) {
  const atStart = month <= MIN_MONTH;
  const atEnd = month >= toISODate().slice(0, 7);
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <Button variant="icon" aria-label="Mês anterior" aria-disabled={atStart} onClick={() => !atStart && onMonthChange(addMonths(month, -1))}>
        <ChevronLeft aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </Button>
      <Heading className="type-body font-semibold first-letter:uppercase" aria-live="polite">
        {fmtMonthYear(`${month}-01`)}
      </Heading>
      <Button variant="icon" aria-label="Próximo mês" aria-disabled={atEnd} onClick={() => !atEnd && onMonthChange(addMonths(month, 1))}>
        <ChevronRight aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </Button>
    </div>
  );
}
