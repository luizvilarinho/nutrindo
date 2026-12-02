"use client";

import { PatientMealCard } from "@/components/domain/patient-meal-card";
import { firstName, fmtDateFull } from "@/lib/format";
import { resolvePlan } from "@/lib/mock/selectors";
import { useMarkPlanRead, usePatientArea } from "../_lib/patient-area";
import { NoPlanState, NutritionistNote, PlanEstimate } from "./plan-blocks";

/** `/p/plano`: plano completo, sem check-in, com opções, substituições e orientações. */
export function PlanView() {
  const { db, patient, current } = usePatientArea();
  useMarkPlanRead(current?.id);
  if (!patient) return null;

  const nutritionist = db.nutritionist;
  const nutriFirst = firstName(nutritionist.name);

  if (!current) {
    return (
      <>
        <h1 className="type-h1">Plano completo</h1>
        <NoPlanState nutritionistFirstName={nutriFirst} />
      </>
    );
  }

  const plan = resolvePlan(db, current, { byTime: true });
  const showNumbers = !patient.hideNumbers;

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="type-body-sm text-text-tertiary">Plano completo</span>
        <h1 className="type-h1 break-words">{current.title}</h1>
        {current.publishedAt && (
          <p className="type-body-lg text-text-secondary">
            Publicado em <span className="tabular-nums">{fmtDateFull(current.publishedAt)}</span> por {nutritionist.name}
          </p>
        )}
      </div>

      {plan.meals.map((m) => (
        <PatientMealCard key={m.meal.id} meal={m} showEstimate={showNumbers} />
      ))}

      <NutritionistNote nutritionistName={nutritionist.name} firstName={nutriFirst} text={current.generalNotes} />

      {showNumbers && <PlanEstimate title="Por dia, seu plano soma cerca de" sum={plan.totals} />}
    </>
  );
}
