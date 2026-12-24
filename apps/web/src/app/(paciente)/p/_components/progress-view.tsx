"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { AdherenceCalendar, initialCalendarMonth } from "@/components/domain/adherence-calendar";
import { CheckInBadge } from "@/components/domain/checkin-badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { usePatientProgress } from "@/lib/api/patient-area";
import { daysBetween, firstName, fmtDateLong, fmtDateShort, fmtDayMonth, fmtTime, toISODate } from "@/lib/format";
import { mealsForDate } from "@nutrindo/core";
import { usePatientArea } from "../_lib/patient-area";
import { CheckInControl } from "./check-in-control";
import { NoLinkState, NoPlanState, PatientPageSkeleton } from "./plan-blocks";

/** Dias anteriores que ainda podem ser registrados (ontem e mais dois). */
const RETRO_DAYS = 3;

/** Estados de dia com algum registro. */
const RECORDED = new Set(["ok", "part", "miss"]);

/** `/p/progresso`: resumo sem julgamento, calendário do mês e os registros do dia escolhido. */
export function ProgressView() {
  const home = usePatientArea();
  const calendarId = useId();
  const dayId = useId();
  const dayCardId = useId();
  const today = toISODate();
  const [selected, setSelected] = useState(today);
  const [calendarMonth, setCalendarMonth] = useState(initialCalendarMonth);
  /** Dia anterior aberto para registro. */
  const [registering, setRegistering] = useState<string | null>(null);
  const progress = usePatientProgress(calendarMonth, home.data?.state === "ok");
  if (home.isPending) return <PatientPageSkeleton />;
  if (home.isError) return <ErrorState onRetry={() => home.refetch()} />;
  // "bloqueado" não chega aqui: a guarda da área mostra o aviso antes.
  if (home.data.state !== "ok") return <NoLinkState />;
  if (progress.isPending) return <PatientPageSkeleton />;
  if (progress.isError) return <ErrorState onRetry={() => progress.refetch()} />;

  const current = home.data.plan;
  const nutriFirst = firstName(home.data.nutritionistName);
  const title = <h1 className="type-h1">Seu progresso</h1>;
  const hasCheckIns = progress.data.hasCheckIns;
  // Sem registros, o calendário ainda aparece se algum dia anterior puder ser registrado (plano publicado antes de hoje).
  const canRegisterPast = current?.publishedAt != null && toISODate(current.publishedAt) < today;

  if (!hasCheckIns && !canRegisterPast) {
    return (
      <>
        {title}
        {current ? (
          <EmptyState
            title="Seus registros aparecem aqui"
            description="Cada vez que você contar como foi uma refeição, o dia ganha uma cor no calendário."
            actions={
              <Link href="/p/hoje" className={buttonClasses("primary")}>
                Ir para Hoje
              </Link>
            }
          />
        ) : (
          <NoPlanState nutritionistFirstName={nutriFirst} />
        )}
      </>
    );
  }

  const month = progress.data.adherence30;
  const weekCount = progress.data.week.filter((d) => d.date <= today && RECORDED.has(d.status)).length;
  const days = new Map(progress.data.days.map((d) => [d.date, d.status]));
  const dayList = progress.data.checkIns.filter((c) => c.date === selected).sort((a, b) => a.at.localeCompare(b.at));
  const daysAgo = daysBetween(selected, today);
  /** Refeições da dieta do dia escolhido (nenhuma em dia sem dieta). */
  const mealsOfSelected = current ? mealsForDate(current, selected) : [];
  const canRegister =
    current !== null &&
    mealsOfSelected.length > 0 &&
    current.publishedAt !== null &&
    daysAgo >= 1 &&
    daysAgo <= RETRO_DAYS &&
    selected >= toISODate(current.publishedAt);
  const editing = canRegister && registering === selected;

  return (
    <>
      {title}

      <Card as="div">
        <dl className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-2">
            <dt className="type-body-sm text-text-secondary">Dias com registro</dt>
            <dd className="type-stat text-text">
              {month.daysWithCheckIn} <span className="type-body text-text-secondary">de {month.totalDays}</span>
            </dd>
            <dd className="type-caption text-text-tertiary">
              {month.sinceFirstPlan ? `desde ${fmtDayMonth(month.since)}` : "nos últimos 30 dias"}
            </dd>
          </div>
          <div className="flex flex-col gap-2">
            <dt className="type-body-sm text-text-secondary">Esta semana</dt>
            <dd className="type-stat text-text">
              {weekCount} <span className="type-body text-text-secondary">{weekCount === 1 ? "dia" : "dias"}</span>
            </dd>
            <dd className="type-caption text-text-tertiary">com algum registro</dd>
          </div>
        </dl>
      </Card>

      <Card aria-labelledby={calendarId}>
        <div className="flex flex-col">
          <h2 id={calendarId} className="type-h4">
            Calendário
          </h2>
          <p className="type-body-sm text-text-secondary">Toque em um dia para ver o que você registrou.</p>
        </div>
        <AdherenceCalendar
          statusOf={(date) => days.get(date) ?? (date > today ? "future" : "empty")}
          month={calendarMonth}
          onMonthChange={(m) => {
            setCalendarMonth(m);
            // A consulta traz só o mês exibido e a semana atual: um dia de outro mês apareceria sem registros.
            setSelected(today);
          }}
          onSelectDay={(date) => {
            setSelected(date);
            // O cartão do dia fica abaixo do calendário: no celular, leva a pessoa até ele.
            document.getElementById(dayCardId)?.scrollIntoView({ block: "nearest" });
          }}
          selectedDate={selected}
        />
      </Card>

      <Card id={dayCardId} aria-labelledby={dayId}>
        <h2 id={dayId} className="type-h4">
          {selected === today ? "Hoje" : fmtDateLong(selected)}
        </h2>
        {editing && current ? (
          <>
            <p className="type-body text-text-secondary">Conte como foi cada refeição deste dia. Dá para registrar até {RETRO_DAYS} dias atrás.</p>
            <ul className="flex flex-col">
              {[...mealsOfSelected]
                .sort((a, b) => a.time.localeCompare(b.time))
                .map((m) => (
                  <li key={m.id} className="flex flex-col gap-4 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
                    <span className="type-caption text-text-tertiary tabular-nums">{m.time}</span>
                    <CheckInControl
                      planId={current.id}
                      mealId={m.id}
                      mealName={m.name}
                      checkIn={dayList.find((c) => c.mealId === m.id)}
                      nutritionistFirstName={nutriFirst}
                      date={selected}
                    />
                  </li>
                ))}
            </ul>
            <Button variant="secondary" className="self-start" onClick={() => setRegistering(null)}>
              Concluir
            </Button>
          </>
        ) : dayList.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <p className="type-body text-text-secondary">
              {days.get(selected) === "off" ? "Seu plano não tem dieta neste dia." : "Nenhum registro neste dia."}
            </p>
            {selected === today && mealsOfSelected.length > 0 && (
              <Link href="/p/hoje" className={buttonClasses("ghost")}>
                Registrar em Hoje
              </Link>
            )}
            {canRegister && (
              <Button variant="secondary" onClick={() => setRegistering(selected)}>
                Registrar este dia
              </Button>
            )}
          </div>
        ) : (
          <ul className="flex flex-col">
            {dayList.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 flex-col">
                    <span className="type-body font-medium break-words text-text">{c.mealName || "Refeição"}</span>
                    <span className="type-caption text-text-tertiary tabular-nums">
                      {toISODate(c.at) === c.date
                        ? `Registrado às ${fmtTime(c.at)}`
                        : `Registrado depois, em ${fmtDateShort(c.at)} às ${fmtTime(c.at)}`}
                    </span>
                  </div>
                  <CheckInBadge status={c.status} />
                </div>
                {c.note && (
                  <p className="rounded-sm bg-surface-muted px-4 py-2 type-body-sm break-words whitespace-pre-line text-text-secondary">
                    Você anotou: “{c.note}”
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {!editing && dayList.length > 0 && canRegister && (
          <Button variant="secondary" className="self-start" onClick={() => setRegistering(selected)}>
            Registrar este dia
          </Button>
        )}
      </Card>
    </>
  );
}
