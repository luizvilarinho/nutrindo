"use client";

import { PatientMealCard } from "@/components/domain/patient-meal-card";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { firstName, fmtDateFull, toISODate } from "@/lib/format";
import { dayForDate, resolveDays, uncoveredWeekdays, weekdaysText } from "@nutrindo/core";
import { useMarkPlanRead, usePatientArea } from "../_lib/patient-area";
import { NoLinkState, NoPlanState, NutritionistNote, PatientPageSkeleton, PlanEstimate, SupplementsCard } from "./plan-blocks";
import { PlanEndNotice } from "./plan-end-notice";

/** `/p/plano`: plano completo, sem check-in, com opções, substituições e orientações. */
export function PlanView() {
  const home = usePatientArea();
  const current = home.data?.plan ?? null;
  useMarkPlanRead(current);
  if (home.isPending) return <PatientPageSkeleton />;
  if (home.isError) return <ErrorState onRetry={() => home.refetch()} />;
  if (home.data.state === "sem-vinculo") return <NoLinkState />;

  const { nutritionistName } = home.data;
  const nutriFirst = firstName(nutritionistName);

  if (!current) {
    return (
      <>
        <h1 className="type-h1">Plano completo</h1>
        <NoPlanState nutritionistFirstName={nutriFirst} hadPlan={home.data.hadPlan} />
      </>
    );
  }

  // Versão publicada: os itens trazem a cópia do alimento, então não precisa do catálogo.
  const days = resolveDays(new Map(), current, { byTime: true });
  const today = toISODate();
  const todayDiet = dayForDate(current, today);
  const free = uncoveredWeekdays(current);
  const showNumbers = !home.data.hideNumbers;
  // "Novo plano" é o título padrão do rascunho, não um nome feito para o paciente.
  const title = current.title === "Novo plano" ? "Seu plano alimentar" : current.title;

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="type-body-sm text-text-tertiary">Plano completo</span>
        <h1 className="type-h1 break-words">{title}</h1>
        {current.publishedAt && (
          <p className="type-body-lg text-text-secondary">
            Publicado em <span className="tabular-nums">{fmtDateFull(current.publishedAt)}</span> por {nutritionistName}
          </p>
        )}
      </div>

      <PlanEndNotice
        endsOn={current.endsOn}
        today={today}
        patientName={home.data.patientName}
        nutritionistName={nutritionistName}
        nutritionistPhone={home.data.nutritionistPhone}
      />

      {current.days && (
        <nav aria-label="Dietas do plano" className="flex flex-wrap gap-2">
          {days.map((d) => (
            <a key={d.id} href={`#dieta-${d.id}`} className={buttonClasses("secondary", "md", "max-w-full")}>
              <span className="truncate">
                {d.name}
                {d.id === todayDiet?.id && " · hoje"}
              </span>
            </a>
          ))}
        </nav>
      )}

      {days.map((d) =>
        d.id ? (
          <section key={d.id} aria-labelledby={`dieta-${d.id}`} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id={`dieta-${d.id}`} className="scroll-mt-24 type-h2 break-words">
                  {d.name}
                </h2>
                {d.id === todayDiet?.id && <Badge tone="success">Hoje</Badge>}
              </div>
              <p className="type-body text-text-secondary first-letter:uppercase">{weekdaysText(d.weekdays, "longo")}</p>
            </div>
            {d.plan.meals.map((m) => (
              <PatientMealCard key={m.meal.id} meal={m} heading="h3" showEstimate={showNumbers} />
            ))}
            {showNumbers && <PlanEstimate title={`Por dia, "${d.name}" soma cerca de`} sum={d.plan.totals} />}
          </section>
        ) : (
          d.plan.meals.map((m) => <PatientMealCard key={m.meal.id} meal={m} showEstimate={showNumbers} />)
        ),
      )}
      {current.days && free.length > 0 && <p className="type-body text-text-secondary">Sem dieta em: {weekdaysText(free, "longo")}.</p>}

      <SupplementsCard text={current.supplements} />
      <NutritionistNote nutritionistName={nutritionistName} firstName={nutriFirst} text={current.generalNotes} />

      {showNumbers && !current.days && <PlanEstimate title="Por dia, seu plano soma cerca de" sum={days[0].plan.totals} />}
    </>
  );
}
