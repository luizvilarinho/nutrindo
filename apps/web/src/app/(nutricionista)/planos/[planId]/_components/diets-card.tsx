"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { DietTabs } from "@/components/domain/diet-tabs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import {
  addDay,
  freeDayName,
  MAX_DAYS,
  PLAN_LIMITS,
  planDays,
  type Plan,
  removeDay,
  renameDay,
  toggleWeekday,
  uncoveredWeekdays,
  WEEKDAY_NAMES,
  weekdaysText,
} from "@nutrindo/core";
import { useBuilder } from "./builder-context";

const NAME_ID = "nome-da-dieta";
const SHORT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Dietas do plano: qual aparece em cada dia da semana. Com uma só, uma linha que oferece criar outra. */
export function DietsCard({ plan }: { plan: Plan }) {
  const { readOnly, dayId, selectDay, edit, remove, confirm } = useBuilder();
  const [moved, setMoved] = useState("");
  const { days } = plan;

  function add(copyFrom?: string | null) {
    let created = "";
    edit((p) => {
      const r = addDay(p, { copyFrom });
      // Num plano vazio nascem duas dietas em branco: começa pela primeira.
      created = p.meals.length === 0 && !p.days ? r.plan.days![0]!.id : r.dayId;
      return r.plan;
    });
    if (!created) return;
    setMoved("");
    selectDay(created);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#${NAME_ID}`)?.select());
  }

  if (!days) {
    if (readOnly) return null;
    const empty = plan.meals.length === 0;
    return (
      <div id="dietas" className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <p className="type-body-sm text-text-secondary">{empty ? "Uma dieta para todos os dias da semana." : "Estas refeições valem para todos os dias."}</p>
        <Menu
          label="Adicionar outra dieta"
          text="Adicionar outra dieta"
          icon={Plus}
          size="sm"
          align="start"
          items={[
            ...(empty ? [] : [{ label: "Duplicar a dieta atual", onSelect: () => add(null) }]),
            { label: "Dieta em branco", onSelect: () => add() },
          ]}
        />
      </div>
    );
  }

  const day = days.find((d) => d.id === dayId) ?? days[0];
  const named = planDays(plan);
  const nameOf = (id: string) => named.find((d) => d.id === id)?.name ?? "";
  const name = nameOf(day.id);
  const free = uncoveredWeekdays(plan);
  const week = (
    <ul aria-label="Resumo da semana" className="flex flex-col gap-1 type-body-sm text-text-secondary">
      {named.map((d) => (
        <li key={d.id} className="break-words">
          <span className="font-medium text-text">{d.name}:</span> {d.weekdays.length > 0 ? weekdaysText(d.weekdays, "curto") : "sem dia escolhido"}
        </li>
      ))}
      {free.length > 0 && <li>Sem dieta: {weekdaysText(free, "curto")}</li>}
    </ul>
  );

  if (readOnly) {
    return (
      <Card aria-labelledby="dietas-da-semana">
        <h2 id="dietas-da-semana" className="type-h4">
          Dietas da semana
        </h2>
        <DietTabs days={named} value={day.id} onChange={selectDay} />
        {week}
      </Card>
    );
  }

  function toggle(weekday: number) {
    const owner = days?.find((d) => d.id !== day.id && d.weekdays.includes(weekday));
    edit((p) => toggleWeekday(p, day.id, weekday));
    setMoved(owner ? `${capitalize(WEEKDAY_NAMES[weekday])} saiu de "${nameOf(owner.id)}".` : "");
  }

  function askRemove() {
    const rest = days?.filter((d) => d.id !== day.id) ?? [];
    confirm({
      title: `Excluir a dieta "${name}"?`,
      description: `As refeições dela saem do rascunho.${rest.length === 1 ? ` A dieta "${nameOf(rest[0].id)}" passa a valer todos os dias.` : ""}`,
      confirmLabel: "Excluir dieta",
      onConfirm: () => {
        setMoved("");
        remove((p) => removeDay(p, day.id), `Dieta "${name}" excluída.`);
        // Com uma dieta só, este cartão some: o foco vai para "Adicionar outra dieta".
        if (rest.length === 1) requestAnimationFrame(() => document.querySelector<HTMLElement>("#dietas button")?.focus());
      },
    });
  }

  return (
    <Card id="dietas" aria-labelledby="dietas-da-semana" className="scroll-mt-24">
      <h2 id="dietas-da-semana" className="type-h4">
        Dietas da semana
      </h2>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <DietTabs
          days={named}
          value={day.id}
          onChange={(id) => {
            setMoved("");
            selectDay(id);
          }}
        />
        {days.length < MAX_DAYS ? (
          <Menu
            label="Adicionar dieta"
            text="Adicionar dieta"
            icon={Plus}
            className="shrink-0"
            items={[
              { label: `Duplicar "${name}"`, onSelect: () => add(day.id) },
              { label: "Dieta em branco", onSelect: () => add() },
            ]}
          />
        ) : (
          <p className="type-body-sm text-text-tertiary">Um plano aceita até {MAX_DAYS} dietas.</p>
        )}
      </div>

      <Field label="Nome da dieta" htmlFor={NAME_ID} className="sm:max-w-80">
        <Input
          value={day.name}
          maxLength={PLAN_LIMITS.dayName}
          onChange={(e) => edit((p) => renameDay(p, day.id, e.target.value))}
          onBlur={(e) => {
            if (!e.target.value.trim()) edit((p) => renameDay(p, day.id, freeDayName(p.days ?? [])));
          }}
        />
      </Field>

      <div className="flex flex-col gap-2">
        <h3 id="dias-da-dieta" className="type-body-sm font-medium text-text">
          Dias em que esta dieta aparece
        </h3>
        <div role="group" aria-labelledby="dias-da-dieta" className="grid grid-cols-7 gap-1 sm:max-w-md sm:gap-2">
          {SHORT.map((short, weekday) => {
            const on = day.weekdays.includes(weekday);
            const owner = on ? undefined : days.find((d) => d.weekdays.includes(weekday));
            const full = capitalize(WEEKDAY_NAMES[weekday]);
            return (
              <button
                key={short}
                type="button"
                aria-pressed={on}
                aria-label={on ? `${full}, nesta dieta` : owner ? `${full}, na dieta ${nameOf(owner.id)}. Mover para ${name}` : `${full}, sem dieta`}
                title={owner ? `Na dieta "${nameOf(owner.id)}"` : undefined}
                onClick={() => toggle(weekday)}
                className={cn(
                  "flex h-12 min-w-0 items-center justify-center rounded-sm border type-button transition-colors duration-150 ease-out sm:h-10",
                  on
                    ? "border-transparent bg-primary text-neutral-0 hover:bg-primary-hover"
                    : owner
                      ? "border-border bg-surface-muted text-text-secondary hover:text-text"
                      : "border-border-strong bg-surface text-text hover:bg-surface-muted",
                )}
              >
                {short}
              </button>
            );
          })}
        </div>
        {day.weekdays.length === 0 ? (
          <p className="type-body-sm text-warning-text">Escolha em quais dias esta dieta aparece. Um dia que já é de outra dieta passa para esta.</p>
        ) : (
          <p className="type-body-sm text-text-tertiary">Toque em um dia para marcar ou desmarcar. Um dia de outra dieta passa para esta.</p>
        )}
        <p aria-live="polite" className="type-body-sm text-text empty:-mt-2">
          {moved}
        </p>
        {week}
      </div>

      <Button variant="ghost" className="self-start" onClick={askRemove}>
        Excluir dieta
      </Button>
    </Card>
  );
}
