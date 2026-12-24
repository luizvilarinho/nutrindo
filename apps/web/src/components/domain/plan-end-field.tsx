"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/input";
import { addDays, fmtDateFull, toISODate } from "@/lib/format";
import { isValidPlanEnd, MAX_PLAN_END_DAYS, PLAN_END_NOTICE_DAYS } from "@nutrindo/core";

const PRESETS = [30, 45, 60];
const NONE = "sem";
const OTHER = "outra";

/** Data que pode ser gravada: nenhuma, ou de hoje até um ano. */
export function isPlanEndReady(value: string | null): boolean {
  return value === null || isValidPlanEnd(value, toISODate());
}

type Props = {
  value: string | null;
  /** Texto vazio = "Outra data" sem data escolhida (não pode ser gravado; veja `isPlanEndReady`). */
  onChange: (value: string | null) => void;
};

/** "Fim do plano": sem data, atalhos de 30, 45 e 60 dias ou uma data. */
export function PlanEndField({ value, onChange }: Props) {
  const today = toISODate();
  const [mode, setMode] = useState(value === null ? NONE : OTHER);

  function choose(next: string) {
    setMode(next);
    if (next === NONE) onChange(null);
    else if (next === OTHER) onChange(value ?? "");
    else onChange(addDays(today, Number(next)));
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="Fim do plano" hint={`O paciente recebe um aviso no app ${PLAN_END_NOTICE_DAYS} dias antes. O plano continua visível depois dessa data.`}>
        <Select value={mode} onChange={(e) => choose(e.target.value)}>
          <option value={NONE}>Sem data de fim</option>
          {PRESETS.map((n) => (
            <option key={n} value={n}>
              Em {n} dias ({fmtDateFull(addDays(today, n))})
            </option>
          ))}
          <option value={OTHER}>Outra data</option>
        </Select>
      </Field>
      {mode === OTHER && (
        <Field label="Data do fim" hint={value ? undefined : "Escolha a data para continuar."} error={value && !isPlanEndReady(value) ? "Escolha uma data de hoje em diante, em até 1 ano." : null}>
          <Input type="date" min={today} max={addDays(today, MAX_PLAN_END_DAYS)} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
        </Field>
      )}
    </div>
  );
}
