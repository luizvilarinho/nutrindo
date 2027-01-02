"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { AdherenceDays } from "@/components/domain/adherence-days";
import { PatientMealCard } from "@/components/domain/patient-meal-card";
import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Meter } from "@/components/ui/meter";
import { cn } from "@/lib/cn";
import { ErrorState } from "@/components/ui/error-state";
import { usePatientProgress } from "@/lib/api/patient-area";
import { addDays, firstName, fmtDateLong, fmtDayMonth, fmtTime, toISODate } from "@/lib/format";
import { dayForDate, mealsForDate, nextDietDate, type Plan, planEnd, resolveMeals, type CheckIn, WEEKDAY_NAMES, weekdayIndex } from "@nutrindo/core";
import { useMarkPlanRead, usePatientArea } from "../_lib/patient-area";
import { CheckInControl } from "./check-in-control";
import { NoLinkState, NoPlanState, NutritionistNote, PatientPageSkeleton, PlanEstimate, SupplementsCard } from "./plan-blocks";
import { PlanEndNotice } from "./plan-end-notice";

/** Antes disso (em minutos até o horário), a próxima refeição pede para registrar depois de comer. */
const EARLY_MINUTES = 60;

function minutesOf(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Hora atual, renovada a cada minuto e quando a aba volta a ficar visível: "próxima" e "hoje" não envelhecem
 * com o app aberto.
 */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return now;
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

/** Dia da semana sem dieta: diz qual é a próxima e quando. */
function NoDietToday({ plan, today }: { plan: Plan; today: string }) {
  const date = nextDietDate(plan, today);
  const diet = date ? dayForDate(plan, date) : null;
  const weekday = date ? weekdayIndex(date) : 0;
  const when = date === addDays(today, 1) ? "amanhã" : `${weekday >= 5 ? "no" : "na"} ${WEEKDAY_NAMES[weekday]}`;
  return (
    <EmptyState
      title="Hoje não tem dieta no seu plano"
      description={diet ? `A próxima é "${diet.name}", ${when}.` : undefined}
      actions={
        <Link href="/p/plano" className={buttonClasses("secondary")}>
          Ver plano completo
        </Link>
      }
    />
  );
}

/** `/p/hoje`: resumo do dia em uma linha, refeições em ordem de horário, check-in de um toque, recado e estimativa. */
export function TodayView() {
  const home = usePatientArea();
  const now = useNow();
  const today = toISODate(now);
  const refetchHome = home.refetch;
  const loadedDay = useRef(today);
  const progress = usePatientProgress(today.slice(0, 7), home.data?.state === "ok");
  const dayTitleId = useId();
  const weekId = useId();
  const [weekOpen, setWeekOpen] = useState(false);
  const nextRef = useRef<HTMLDivElement>(null);
  const current = home.data?.plan ?? null;
  // Com o aviso de fim no topo, a tela não rola sozinha: ele sairia da vista.
  const canScroll = home.isSuccess && planEnd(current?.endsOn ?? null, today) === null;
  useMarkPlanRead(current);

  // Na virada do dia, os registros de hoje vêm de novo do servidor.
  useEffect(() => {
    if (loadedDay.current === today) return;
    loadedDay.current = today;
    void refetchHome();
  }, [today, refetchHome]);

  // Quando o plano aparece, rola até a próxima refeição (só uma vez, para não pular a tela depois de um registro).
  useEffect(() => {
    if (canScroll) nextRef.current?.scrollIntoView({ block: "start" });
  }, [canScroll]);

  if (home.isPending) return <PatientPageSkeleton />;
  if (home.isError) return <ErrorState onRetry={() => home.refetch()} />;
  if (home.data.state === "sem-vinculo") return <NoLinkState withActions />;

  const { patientName, nutritionistName } = home.data;
  const nutriFirst = firstName(nutritionistName);

  const header = (
    <div className="flex flex-col gap-2">
      <span className="type-body-sm text-text-tertiary">{fmtDateLong(now)}</span>
      <h1 className="type-h1">Olá, {firstName(patientName)}</h1>
      {current?.publishedAt && (
        <p className="type-body-lg text-text-secondary">
          Seu plano com {nutritionistName}, atualizado em {fmtDayMonth(current.publishedAt)}.
        </p>
      )}
    </div>
  );

  if (!current) {
    return (
      <>
        {header}
        <NoPlanState nutritionistFirstName={nutriFirst} hadPlan={home.data.hadPlan} />
      </>
    );
  }

  // Versão publicada: os itens trazem a cópia do alimento, então não precisa do catálogo.
  const diet = dayForDate(current, today);
  const plan = resolveMeals(new Map(), mealsForDate(current, today), { byTime: true });
  const byMeal = new Map<string, CheckIn>(home.data.checkInsToday.filter((c) => c.date === today).map((c) => [c.mealId, c]));
  const nowHM = fmtTime(now);
  const nowMinutes = minutesOf(nowHM);
  const nextIdx = plan.meals.findIndex((m) => m.meal.time > nowHM);
  const registered = plan.meals.filter((m) => byMeal.has(m.meal.id)).length;

  const week = new Map((progress.data?.week ?? []).map((d) => [d.date, d.status]));
  const weekDays = [...week.keys()].filter((d) => d <= today && week.get(d) !== "off");
  const daysWithRecord = weekDays.filter((d) => ["ok", "part", "miss"].includes(week.get(d)!)).length;
  const phrase =
    daysWithRecord === 0
      ? "Registre como foi cada refeição com um toque."
      : daysWithRecord === weekDays.length
        ? "Você registrou todos os dias desta semana. Continue no seu ritmo."
        : `Cada registro ajuda ${nutriFirst} a acompanhar você.`;

  const notice = (
    <PlanEndNotice
      endsOn={current.endsOn}
      today={today}
      patientName={patientName}
      nutritionistName={nutritionistName}
      nutritionistPhone={home.data.nutritionistPhone}
    />
  );
  const note = (
    <>
      <SupplementsCard text={current.supplements} />
      <NutritionistNote nutritionistName={nutritionistName} firstName={nutriFirst} text={current.generalNotes} />
    </>
  );

  if (!diet) {
    return (
      <>
        {header}
        {notice}
        <NoDietToday plan={current} today={today} />
        {note}
      </>
    );
  }

  return (
    <>
      {header}
      {notice}

      <Card aria-labelledby={dayTitleId}>
        {diet.id && (
          <p className="type-body text-text-secondary">
            Dieta de hoje: <span className="font-medium text-text">{diet.name}</span>
          </p>
        )}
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
            <AdherenceDays statusOf={(date) => week.get(date) ?? (date > today ? "future" : "empty")} />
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
          planId: current.id,
          mealId: m.meal.id,
          mealName: m.meal.name,
          checkIn,
          nutritionistFirstName: nutriFirst,
          date: today,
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

      {note}

      {!home.data.hideNumbers && <PlanEstimate title="O plano de hoje soma cerca de" sum={plan.totals} />}
    </>
  );
}
