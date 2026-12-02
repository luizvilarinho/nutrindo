"use client";

import { MacroLabel } from "@/components/domain/macro-label";
import { PatientMealCard } from "@/components/domain/patient-meal-card";
import { Dialog } from "@/components/ui/dialog";
import { firstName, fmtDayMonth, fmtKcal, fmtNumber } from "@/lib/format";
import { resolvePlan } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import type { Patient, Plan } from "@/lib/mock/types";
import { isPartial } from "@/lib/nutrition";

type Props = { open: boolean; onClose: () => void; plan: Plan; patient: Patient | null };

/** "Ver como paciente": o plano numa moldura de celular, como a área do paciente mostra. */
export function PatientPreviewDialog({ open, onClose, plan, patient }: Props) {
  const db = useDb();
  const resolved = resolvePlan(db, plan, { byTime: true });
  const nutri = db.nutritionist.name;
  const hide = patient?.hideNumbers ?? false;
  const t = resolved.totals.totals;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title="Ver como paciente"
      description={hide ? "Calorias e macros estão ocultos para este paciente." : "Prévia da área do paciente no celular."}
    >
      <div className="mx-auto h-[640px] max-h-[70dvh] w-full max-w-[390px] overflow-y-auto rounded-md border-2 border-neutral-800 bg-bg">
        <div className="flex flex-col gap-6 px-4 py-6">
          <div className="flex flex-col gap-2">
            <h3 className="type-h1">Olá, {patient ? firstName(patient.name) : "paciente"}</h3>
            <p className="type-body text-text-secondary">
              Seu plano com {nutri}, atualizado em {fmtDayMonth(plan.updatedAt)}.
            </p>
          </div>
          {resolved.meals.length === 0 && <p className="type-body text-text-secondary">O plano ainda não tem refeições.</p>}
          {resolved.meals.map((m) => (
            <PatientMealCard key={m.meal.id} meal={m} showEstimate={!hide} />
          ))}
          {plan.generalNotes.trim() && (
            <section className="flex flex-col gap-2 rounded-md bg-accent-subtle p-4">
              <h4 className="type-body font-semibold text-text">Recado de {firstName(nutri)}</h4>
              <p className="break-words whitespace-pre-line type-body text-text-secondary">{plan.generalNotes}</p>
            </section>
          )}
          {!hide && resolved.meals.length > 0 && (
            <section className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4">
              <h4 className="type-body-sm text-text-secondary">O plano de hoje soma cerca de</h4>
              <p className="type-stat tabular-nums text-text">{fmtKcal(t.kcal)}</p>
              <p className="flex flex-wrap gap-2">
                <MacroLabel macro="proteinG" size="md">
                  Proteína {fmtNumber(t.proteinG)} g
                </MacroLabel>
                <MacroLabel macro="carbsG" size="md">
                  Carboidrato {fmtNumber(t.carbsG)} g
                </MacroLabel>
                <MacroLabel macro="fatG" size="md">
                  Gordura {fmtNumber(t.fatG)} g
                </MacroLabel>
              </p>
              <p className="type-caption text-text-tertiary">
                Valores aproximados{isPartial(resolved.totals.missing) ? ", alguns alimentos sem informação completa" : ""}.
              </p>
            </section>
          )}
        </div>
      </div>
    </Dialog>
  );
}
