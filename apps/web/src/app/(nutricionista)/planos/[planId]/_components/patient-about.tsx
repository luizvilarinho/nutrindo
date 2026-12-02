"use client";

import { ChevronDown, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/cn";
import { firstName as firstNameOf, fmtDateShort, fmtNumber } from "@/lib/format";
import type { Patient } from "@nutrindo/core";
import { latestAssessment } from "../../../pacientes/[id]/_lib/patient";

/** Restrição informada e diferente de "Nenhuma..." (a anamnese é texto livre). */
function restrictionOf(patient: Patient): string | null {
  const text = patient.anamnesis?.restrictions.trim() ?? "";
  return text && !/^nenhum/i.test(text) ? text : null;
}

/** Faixa recolhível "Sobre <nome>" no topo do construtor: anamnese resumida e peso/altura da última avaliação. */
export function PatientAbout({ patient }: { patient: Patient }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const anamnesis = patient.anamnesis;
  const assessment = latestAssessment(patient);
  const firstName = firstNameOf(patient.name);
  const restriction = restrictionOf(patient);
  const body = assessment ? `${fmtNumber(assessment.weightKg, 1)} kg · ${fmtNumber(assessment.heightM, 2)} m` : null;
  const rows = anamnesis
    ? [
        ...(restriction ? [] : [{ label: "Restrições e alergias", value: anamnesis.restrictions }]),
        { label: "Aversões", value: anamnesis.aversions },
        { label: "Preferências", value: anamnesis.preferences },
        { label: "Rotina e horários", value: anamnesis.routine },
      ]
    : [];

  return (
    <section aria-label={`Sobre ${firstName}`} className="rounded-md border border-border bg-surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-full min-w-0 items-center gap-2 px-4 py-2 text-left sm:px-6"
      >
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-text-secondary transition-transform duration-200", !open && "-rotate-90")} />
        <span className="shrink-0 type-body-sm font-semibold text-text">Sobre {firstName}</span>
        {restriction && !open && (
          <span className="flex min-w-0 items-center gap-2 type-body-sm text-warning-text" title={restriction}>
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{restriction}</span>
          </span>
        )}
        {body && !open && !restriction && <span className="truncate type-body-sm tabular-nums text-text-tertiary">{body}</span>}
      </button>
      {open && (
        <div id={bodyId} className="flex flex-col gap-4 border-t border-border px-4 py-4 sm:px-6">
          {anamnesis ? (
            <>
              {restriction && (
                <Alert tone="warning" title="Restrições e alergias">
                  <span className="break-words whitespace-pre-line">{restriction}</span>
                </Alert>
              )}
              <dl className={cn("grid gap-4 type-body-sm", restriction ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
                {rows.map((r) => (
                  <AboutRow key={r.label} label={r.label} value={r.value} />
                ))}
              </dl>
            </>
          ) : (
            <p className="type-body-sm text-text-secondary">Anamnese ainda não preenchida.</p>
          )}
          <p className="type-body-sm tabular-nums text-text-secondary">
            {assessment ? `Peso ${fmtNumber(assessment.weightKg, 1)} kg · Altura ${fmtNumber(assessment.heightM, 2)} m · avaliação de ${fmtDateShort(assessment.date)}` : "Sem avaliação registrada."}
          </p>
          <Link href={`/pacientes/${patient.id}/anamnese`} className="self-start type-body-sm font-medium text-primary hover:underline">
            {anamnesis ? "Abrir anamnese" : "Preencher anamnese"}
          </Link>
        </div>
      )}
    </section>
  );
}

function AboutRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <dt className="text-text-tertiary">{label}</dt>
      <dd className="break-words whitespace-pre-line text-text">{value.trim() || "—"}</dd>
    </div>
  );
}
