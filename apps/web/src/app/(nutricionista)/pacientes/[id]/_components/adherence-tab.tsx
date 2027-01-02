"use client";

import { useState } from "react";
import { AdherenceCalendar, initialCalendarMonth } from "@/components/domain/adherence-calendar";
import { CheckInBadge } from "@/components/domain/checkin-badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Meter } from "@/components/ui/meter";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdherence, useAdherenceCalendar, useCheckIns } from "@/lib/api/follow-up";
import { usePatient } from "@/lib/api/patients";
import { daysSince, fmtDateLong, fmtDateShort, fmtNumber, fmtPercent, fmtTime } from "@/lib/format";
import { planDays, weekdaysText, type Adherence, type CheckIn, type DayStatus } from "@nutrindo/core";
import { TabSkeleton } from "./tab-skeleton";

const DAYS_PAGE = 14;

function dayTitle(date: string): string {
  const d = daysSince(date);
  if (d === 0) return "Hoje";
  if (d === 1) return "Ontem";
  return fmtDateLong(date);
}

/** Indicador de 7 ou 30 dias, com o próprio carregamento e erro. */
function IndicatorCard({ title, days, patientId }: { title: string; days: 7 | 30; patientId: string }) {
  const q = useAdherence(patientId, days);
  if (q.data) return <Indicator title={title} a={q.data} />;
  return (
    <Card>
      <CardHeader title={title} />
      {q.isError ? <ErrorState compact onRetry={() => q.refetch()} /> : <Skeleton className="h-28 w-full" />}
    </Card>
  );
}

function Indicator({ title, a }: { title: string; a: Adherence }) {
  return (
    <Card>
      <CardHeader title={title} description={a.sinceFirstPlan ? `Desde a publicação do plano, em ${fmtDateShort(a.since)}` : undefined} />
      <div className="grid grid-cols-2 gap-6">
        <p className="flex flex-col">
          <span className="type-stat tabular-nums">{fmtPercent(a.coverage)}</span>
          <span className="type-body-sm text-text-secondary">
            {a.coverage == null ? "Sem refeições previstas no período" : "Registro: refeições previstas que foram registradas"}
          </span>
        </p>
        <p className="flex flex-col">
          <span className="type-stat tabular-nums">{fmtPercent(a.followedPct)}</span>
          <span className="type-body-sm text-text-secondary">
            {a.followedPct == null ? "Sem check-ins no período" : "Seguidas: entre as registradas. Em parte conta como meia"}
          </span>
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-border pt-4 type-body-sm sm:grid-cols-3">
        <div className="flex flex-col">
          <dt className="text-text-tertiary">Registradas</dt>
          <dd className="tabular-nums">
            {fmtNumber(a.checkIns)}
            {a.expected > 0 && ` de ${fmtNumber(a.expected)}`}
          </dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-text-tertiary">Dias com check-in</dt>
          <dd className="tabular-nums">
            {a.daysWithCheckIn} de {a.totalDays}
          </dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-text-tertiary">Segui</dt>
          <dd className="tabular-nums">{a.followed}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-text-tertiary">Em parte</dt>
          <dd className="tabular-nums">{a.partial}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-text-tertiary">Não segui</dt>
          <dd className="tabular-nums">{a.missed}</dd>
        </div>
      </dl>
    </Card>
  );
}

export function AdherenceTab({ patientId }: { patientId: string }) {
  const query = usePatient(patientId);
  const checkIns = useCheckIns(patientId);
  const [month, setMonth] = useState(initialCalendarMonth);
  const calendar = useAdherenceCalendar(patientId, month);
  const [filter, setFilter] = useState<"todos" | "nota">("todos");
  const [daysShown, setDaysShown] = useState(DAYS_PAGE);
  if (!query.data) return query.isPending ? <TabSkeleton /> : null;
  if (checkIns.isPending) return <TabSkeleton />;
  if (checkIns.isError) {
    return (
      <Card>
        <ErrorState onRetry={() => checkIns.refetch()} />
      </Card>
    );
  }

  const { patient, overview } = query.data;
  const current = overview.plans.current;
  // Do dia mais recente para o mais antigo; no mesmo dia, o registro mais recente primeiro.
  const all = [...checkIns.data].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
  const days = new Map((calendar.data ?? []).map((d) => [d.date, d.status]));
  const statusOf = (date: string): DayStatus => days.get(date) ?? "before";

  if (!current && all.length === 0) {
    return (
      <Card>
        <EmptyState
          compact
          title="Sem plano publicado"
          description="Publique um plano para o paciente começar a registrar como foi cada refeição."
        />
      </Card>
    );
  }

  const byMeal = current
    ? [...overview.currentMeals]
        .sort((x, y) => x.time.localeCompare(y.time))
        .map((m) => {
          // A refeição mantém o id quando o plano é editado: conta também as versões anteriores.
          const list = all.filter((c) => c.mealId === m.id);
          // Mesma conta das seguidas: em parte conta como meia.
          const followed = list.filter((c) => c.status === "segui").length + 0.5 * list.filter((c) => c.status === "parcial").length;
          return { meal: m, total: list.length, pct: list.length ? (followed / list.length) * 100 : null };
        })
    : [];

  const filtered = filter === "nota" ? all.filter((c) => c.note.trim()) : all;
  const groups: { date: string; items: CheckIn[] }[] = [];
  for (const c of filtered) {
    const last = groups[groups.length - 1];
    if (last && last.date === c.date) last.items.push(c);
    else groups.push({ date: c.date, items: [c] });
  }
  const visible = groups.slice(0, daysShown);

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <IndicatorCard title="Últimos 7 dias" days={7} patientId={patient.id} />
        <IndicatorCard title="Últimos 30 dias" days={30} patientId={patient.id} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Card aria-labelledby="adesao-calendario">
          <CardHeader id="adesao-calendario" title="Calendário" />
          {calendar.isError ? (
            <ErrorState compact onRetry={() => calendar.refetch()} />
          ) : calendar.isPending ? (
            <Skeleton className="h-72 w-full" />
          ) : (
            <AdherenceCalendar statusOf={statusOf} month={month} onMonthChange={setMonth} />
          )}
        </Card>

        <Card aria-labelledby="adesao-refeicao">
          <CardHeader
            id="adesao-refeicao"
            title="Por refeição"
            description={
              current
                ? `Plano vigente: ${current.title} · inclui os registros de antes das edições do plano`
                : undefined
            }
          />
          {current ? (
            <div className="flex flex-col gap-6">
              {planDays({ days: overview.currentDays }).map((d) => (
                <div key={d.id} className="flex flex-col gap-4">
                  {d.id && (
                    <h3 className="type-body-sm font-medium text-text">
                      {d.name} <span className="font-normal text-text-tertiary">· {weekdaysText(d.weekdays, "curto")}</span>
                    </h3>
                  )}
                  <ul className="flex flex-col gap-4">
                    {byMeal
                      .filter(({ meal }) => !d.id || meal.dayId === d.id)
                      .map(({ meal, total, pct }) => (
                        <li key={meal.id} className="flex flex-col gap-2">
                          <div className="flex items-baseline justify-between gap-4 type-body-sm">
                            <span className="min-w-0 truncate" title={meal.name}>
                              <span className="tabular-nums text-text-tertiary">{meal.time}</span> {meal.name}
                            </span>
                            <span className="shrink-0 tabular-nums text-text-secondary">
                              {pct == null ? "Sem check-ins" : `${fmtPercent(pct)} seguidas · ${fmtNumber(total)} ${total === 1 ? "check-in" : "check-ins"}`}
                            </span>
                          </div>
                          <Meter value={pct ?? 0} max={100} label={`${meal.name}: ${pct == null ? "sem check-ins" : `${fmtPercent(pct)} seguidas`}`} />
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="type-body-sm text-text-secondary">Sem plano vigente. Os check-ins abaixo são de versões anteriores.</p>
          )}
        </Card>
      </div>

      <Card padding="flush" aria-labelledby="adesao-checkins">
        <CardHeader
          inset
          id="adesao-checkins"
          title="Check-ins"
          action={
            <Segmented
              label="Filtrar check-ins"
              value={filter}
              onChange={(v) => {
                setFilter(v);
                setDaysShown(DAYS_PAGE);
              }}
              options={[
                { value: "todos", label: "Todos" },
                { value: "nota", label: "Com observação" },
              ]}
            />
          }
        />
        {visible.length === 0 ? (
          <p className="border-t border-border px-4 py-6 type-body-sm text-text-secondary sm:px-6">
            {filter === "nota" ? "Nenhum check-in com observação." : "Nenhum check-in ainda."}
          </p>
        ) : (
          <ul className="flex flex-col">
            {visible.map((g) => (
              <li key={g.date} className="flex flex-col border-t border-border">
                <h3 className="bg-surface-muted px-4 py-2 type-body-sm font-medium text-text-secondary sm:px-6">{dayTitle(g.date)}</h3>
                <ul className="flex flex-col">
                  {g.items.map((c) => (
                    <li key={c.id} className="flex items-start gap-4 border-t border-border px-4 py-4 first:border-t-0 sm:px-6">
                      <CheckInBadge status={c.status} />
                      <div className="flex min-w-0 flex-1 flex-col gap-2">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                          <span className="font-medium">{c.mealName}</span>
                          <span className="type-body-sm tabular-nums text-text-tertiary">{fmtTime(c.at)}</span>
                        </div>
                        {c.note && <p className="rounded-sm bg-surface-muted px-4 py-2 type-body-sm break-words text-text-secondary">{c.note}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        {groups.length > daysShown && (
          <div className="border-t border-border px-4 py-2 sm:px-6">
            <Button variant="ghost" onClick={() => setDaysShown((n) => n + DAYS_PAGE)}>
              Mostrar mais
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
