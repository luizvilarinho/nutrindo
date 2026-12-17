"use client";

import { PatientMealCard } from "@/components/domain/patient-meal-card";
import { ErrorState } from "@/components/ui/error-state";
import { firstName, fmtDateFull } from "@/lib/format";
import { resolveMeals } from "@nutrindo/core";
import { useMarkPlanRead, usePatientArea } from "../_lib/patient-area";
import { NoLinkState, NoPlanState, NutritionistNote, PatientPageSkeleton, PlanEstimate } from "./plan-blocks";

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
        <NoPlanState nutritionistFirstName={nutriFirst} />
      </>
    );
  }

  // Versão publicada: os itens trazem a cópia do alimento, então não precisa do catálogo.
  const plan = resolveMeals(new Map(), current.meals, { byTime: true });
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

      {plan.meals.map((m) => (
        <PatientMealCard key={m.meal.id} meal={m} showEstimate={showNumbers} />
      ))}

      <NutritionistNote nutritionistName={nutritionistName} firstName={nutriFirst} text={current.generalNotes} />

      {showNumbers && <PlanEstimate title="Por dia, seu plano soma cerca de" sum={plan.totals} />}
    </>
  );
}
