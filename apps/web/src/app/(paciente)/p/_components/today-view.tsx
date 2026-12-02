"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { AdherenceDays, mondayOf } from "@/components/domain/adherence-days";
import { PatientMealCard } from "@/components/domain/patient-meal-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { cn } from "@/lib/cn";
import { addDays, firstName, fmtDateLong, fmtDayMonth, fmtTime, toISODate } from "@/lib/format";
import { checkInsFor, dayStatus, resolvePlan } from "@/lib/mock/selectors";
import type { CheckIn } from "@/lib/mock/types";
import { useMarkPlanRead, usePatientArea } from "../_lib/patient-area";
import { CheckInControl } from "./check-in-control";
import { NoPlanState, NutritionistNote, PlanEstimate } from "./plan-blocks";

/** Antes disso (em minutos até o horário), a próxima refeição pede para registrar depois de comer. */
const EARLY_MINUTES = 60;

function minutesOf(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/** Próxima refeição ainda distante: "Registre depois de comer"; "Já comi" abre os três botões. */
function EarlyCheckIn(props: ComponentProps<typeof CheckInControl>) {
  const [open, setOpen] = useState(Boolean(props.checkIn));
  const ref = useRef<HTMLDivElement>(null);
  const focusFirst = useRef(false);

  // Ao tocar em "Já comi", o foco vai para o primeiro botão do registro (o "Já comi" some).
  useEffect(() => {
    if (!open || !focusFirst.current) return;
    focusFirst.current = false;
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [open]);

  if (open) {
    return (
      <div ref={ref}>
        <CheckInControl {...props} />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className="type-body text-text-secondary">Registre depois de comer.</p>
      <Button
        variant="secondary"
        onClick={() => {
          focusFirst.current = true;
          setOpen(true);
        }}
      >
        Já comi
      </Button>
    </div>
  );
}

/** `/p/hoje`: resumo do dia em uma linha, refeições em ordem de horário, check-in de um toque, recado e estimativa. */
export function TodayView() {
  const { db, patient, current } = usePatientArea();
  const dayTitleId = useId();
  const weekId = useId();
  const [weekOpen, setWeekOpen] = useState(false);
  const nextRef = useRef<HTMLDivElement>(null);
  useMarkPlanRead(current?.id);

  // Ao abrir, rola até a próxima refeição (só na montagem, para não pular a tela depois de um registro).
  useEffect(() => {
    nextRef.current?.scrollIntoView({ block: "start" });
  }, []);

  if (!patient) return null;

  const now = new Date();
  const today = toISODate(now);
  const nutritionist = db.nutritionist;
  const nutriFirst = firstName(nutritionist.name);

  const header = (
    <div className="flex flex-col gap-2">
      <span className="type-body-sm text-text-tertiary">{fmtDateLong(now)}</span>
      <h1 className="type-h1">Olá, {firstName(patient.name)}</h1>
      {current?.publishedAt && (
        <p className="type-body-lg text-text-secondary">
          Seu plano com {nutritionist.name}, atualizado em {fmtDayMonth(current.publishedAt)}.
        </p>
      )}
    </div>
  );

  if (!current) {
    return (
      <>
        {header}
        <NoPlanState nutritionistFirstName={nutriFirst} />
      </>
    );
  }

  const plan = resolvePlan(db, current, { byTime: true });
  const byMeal = new Map<string, CheckIn>(checkInsFor(db, patient.id, today).map((c) => [c.mealId, c]));
  const nowHM = fmtTime(now);
  const nowMinutes = minutesOf(nowHM);
  const nextIdx = plan.meals.findIndex((m) => m.meal.time > nowHM);
  const registered = plan.meals.filter((m) => byMeal.has(m.meal.id)).length;

  const monday = mondayOf(today);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => d <= today);
  const daysWithRecord = weekDays.filter((d) => checkInsFor(db, patient.id, d).length > 0).length;
  const phrase =
    daysWithRecord === 0
      ? "Registre como foi cada refeição com um toque."
      : daysWithRecord === weekDays.length
        ? "Você registrou todos os dias desta semana. Continue no seu ritmo."
        : `Cada registro ajuda ${nutriFirst} a acompanhar você.`;

  return (
    <>
      {header}

      <Card aria-labelledby={dayTitleId}>
        <div className="flex items-center gap-4">
          <h2 id={dayTitleId} className="shrink-0 type-body font-semibold text-text">
            Seu dia
          </h2>
          <Meter
            value={registered}
            max={Math.max(plan.meals.length, 1)}
            label={`${registered} de ${plan.meals.length} refeições registradas hoje`}
            className="min-w-12 flex-1"
          />
          <span className="shrink-0 type-body-sm text-text-secondary tabular-nums">
            {registered} de {plan.meals.length}
          </span>
          <button
            type="button"
            aria-expanded={weekOpen}
            aria-controls={weekId}
            onClick={() => setWeekOpen((o) => !o)}
            className="inline-flex min-h-12 shrink-0 items-center gap-2 type-button text-primary sm:min-h-10"
          >
            Ver semana
            <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform duration-150 ease-out", weekOpen && "rotate-180")} />
          </button>
        </div>
        {weekOpen && (
          <div id={weekId} className="flex flex-col gap-4">
            <AdherenceDays statusOf={(date) => dayStatus(db, patient.id, date)} />
            <p className="type-body-sm text-text-secondary">{phrase}</p>
          </div>
        )}
      </Card>

      {plan.meals.map((m, i) => {
        const checkIn = byMeal.get(m.meal.id);
        const isNext = i === nextIdx;
        const canCheckIn = nextIdx === -1 || i <= nextIdx || Boolean(checkIn);
        // Mantém o mesmo componente depois do registro, para o foco voltar a "Alterar registro".
        const early = isNext && minutesOf(m.meal.time) - nowMinutes > EARLY_MINUTES;
        const control = {
          patientId: patient.id,
          planId: current.id,
          mealId: m.meal.id,
          mealName: m.meal.name,
          checkIn,
          nutritionistFirstName: nutriFirst,
        };
        const card = (
          <PatientMealCard key={m.meal.id} meal={m} next={isNext} status={checkIn?.status}>
            {early ? <EarlyCheckIn {...control} /> : canCheckIn && <CheckInControl {...control} />}
          </PatientMealCard>
        );
        // A primeira refeição já fica à vista; a partir da segunda, a tela rola até a próxima.
        return isNext && i > 0 ? (
          <div key={m.meal.id} ref={nextRef} className="scroll-mt-24">
            {card}
          </div>
        ) : (
          card
        );
      })}

      <NutritionistNote nutritionistName={nutritionist.name} firstName={nutriFirst} text={current.generalNotes} />

      {!patient.hideNumbers && <PlanEstimate title="O plano de hoje soma cerca de" sum={plan.totals} />}
    </>
  );
}
