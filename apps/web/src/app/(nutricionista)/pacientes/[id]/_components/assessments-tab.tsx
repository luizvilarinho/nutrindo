"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useAddAssessment } from "@/lib/api/clinical";
import { errorMessage } from "@/lib/api/errors";
import { usePatient } from "@/lib/api/patients";
import { fmtDateFull, fmtNumber, plural, toISODate } from "@/lib/format";
import { bmi, assessmentSchema, fieldErrors, parseDecimal } from "@nutrindo/core";
import { fmtSigned } from "../_lib/energy";
import { latestAssessment } from "../_lib/patient";
import { EditPatientDialog } from "./patient-dialogs";
import { TabSkeleton } from "./tab-skeleton";

const FIELD_ORDER = ["date", "weightKg", "heightM"];

export function AssessmentsTab({ patientId }: { patientId: string }) {
  const query = usePatient(patientId);
  const add = useAddAssessment();
  const loaded = query.data?.patient;
  const formRef = useRef<HTMLFormElement>(null);
  // A aba só aparece depois que o cabeçalho carregou o paciente (mesma consulta em cache).
  const [values, setValues] = useState(() => ({
    date: toISODate(),
    weightKg: "",
    heightM: loaded ? fmtHeightInput(latestAssessment(loaded)?.heightM) : "",
  }));
  const [submitted, setSubmitted] = useState(false);
  /** Depois da primeira avaliação: ponte para a meta por fórmula. */
  const [firstSaved, setFirstSaved] = useState(false);
  const [editPatientOpen, setEditPatientOpen] = useState(false);
  const toast = useToast();
  if (!loaded) return query.isPending ? <TabSkeleton /> : null;
  const patient = loaded;

  const result = assessmentSchema.safeParse(values);
  const errors = result.success ? {} : fieldErrors(result.error);
  const shown = submitted ? errors : {};
  const w = parseDecimal(values.weightKg);
  const h = parseDecimal(values.heightM);
  const previewBmi = w && h && !Number.isNaN(w) && !Number.isNaN(h) && h >= 0.4 && h <= 2.5 && w >= 2 ? bmi(w, h) : null;

  const list = [...patient.assessments].reverse().sort((a, b) => b.date.localeCompare(a.date));
  // A meta por fórmula também usa idade e sexo: pede aqui o que falta no cadastro, antes da ponte para a meta.
  const missingForFormula = [!patient.birthDate && "a data de nascimento", !patient.sex && "o sexo"].filter(Boolean);

  function set(key: keyof typeof values, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!result.success) {
      const first = FIELD_ORDER.find((k) => errors[k]);
      formRef.current?.querySelector<HTMLElement>(`[name="${first ?? "date"}"]`)?.focus();
      return;
    }
    if (add.isPending) return;
    const first = patient.assessments.length === 0;
    add.mutate(
      { patientId: patient.id, ...values },
      {
        onSuccess: () => {
          if (first) setFirstSaved(true);
          setValues((v) => ({ ...v, date: toISODate(), weightKg: "" }));
          setSubmitted(false);
          toast("Avaliação registrada. A mais recente é usada no cálculo das metas.");
        },
      },
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:gap-6">
      {firstSaved && (
        <Alert
          tone="success"
          className="lg:col-span-2"
          action={
            <Link href={`/pacientes/${patient.id}/metas?editar=1`} className={buttonClasses("secondary", "sm")}>
              Definir meta com estes dados
            </Link>
          }
        >
          Próximo passo: definir a meta com o peso e a altura desta avaliação.
        </Alert>
      )}
      {missingForFormula.length > 0 && (
        <Alert
          tone="warning"
          className="lg:col-span-2"
          action={
            <Button variant="secondary" size="sm" onClick={() => setEditPatientOpen(true)}>
              Editar dados
            </Button>
          }
        >
          {missingForFormula.length > 1 ? "Faltam" : "Falta"} {missingForFormula.join(" e ")} no cadastro. Sem isso, a meta não pode ser
          calculada por fórmula.
        </Alert>
      )}
      <Card aria-labelledby="nova-avaliacao" className="self-start">
        <CardHeader id="nova-avaliacao" title="Nova avaliação" />
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
          <Field label="Data" required error={shown.date}>
            <Input name="date" type="date" max={toISODate()} value={values.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Peso (kg)" required error={shown.weightKg}>
              <Input name="weightKg" inputMode="decimal" placeholder="72,4" value={values.weightKg} onChange={(e) => set("weightKg", e.target.value)} />
            </Field>
            <Field label="Altura (m)" required error={shown.heightM}>
              <Input name="heightM" inputMode="decimal" placeholder="1,65" value={values.heightM} onChange={(e) => set("heightM", e.target.value)} />
            </Field>
          </div>
          <p className="flex items-baseline justify-between gap-4 rounded-sm bg-surface-muted px-4 py-2 type-body-sm">
            <span className="text-text-secondary">IMC calculado</span>
            <span className="font-medium tabular-nums">{previewBmi ? fmtNumber(previewBmi, 1) : "—"}</span>
          </p>
          {add.isError && <Alert tone="danger">{errorMessage(add.error, "Não foi possível salvar. Tente de novo.")}</Alert>}
          <Button variant="primary" type="submit" disabled={add.isPending}>
            {add.isPending ? "Registrando…" : "Registrar avaliação"}
          </Button>
        </form>
      </Card>

      <Card padding="flush" aria-labelledby="historico-avaliacoes">
        <CardHeader inset id="historico-avaliacoes" title="Histórico" description={list.length ? plural(list.length, "avaliação", "avaliações") : undefined} />
        {list.length === 0 ? (
          <div className="border-t border-border px-4 sm:px-6">
            <EmptyState compact title="Nenhuma avaliação registrada" description="Registre peso e altura para acompanhar a evolução e calcular as metas." />
          </div>
        ) : (
          <>
            <table className="hidden w-full type-body-sm sm:table">
              <thead className="bg-surface-muted text-text-secondary">
                <tr>
                  <th scope="col" className="h-10 px-6 text-left font-medium">
                    Data
                  </th>
                  <th scope="col" className="px-4 text-right font-medium">
                    Peso
                  </th>
                  <th scope="col" className="px-4 text-right font-medium">
                    Altura
                  </th>
                  <th scope="col" className="px-4 text-right font-medium">
                    IMC
                  </th>
                  <th scope="col" className="px-6 text-right font-medium">
                    Variação
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((a, i) => {
                  const prev = list[i + 1];
                  return (
                    <tr key={a.id} className="border-t border-border">
                      <td className="h-12 px-6">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums">{fmtDateFull(a.date)}</span>
                          {i === 0 && <Badge tone="success">Usada nas metas</Badge>}
                        </span>
                      </td>
                      <td className="px-4 text-right font-medium tabular-nums">{fmtNumber(a.weightKg, 1)} kg</td>
                      <td className="px-4 text-right tabular-nums">{fmtNumber(a.heightM, 2)} m</td>
                      <td className="px-4 text-right tabular-nums">{fmtNumber(bmi(a.weightKg, a.heightM), 1)}</td>
                      <td className="px-6 text-right tabular-nums text-text-secondary">{prev ? `${fmtSigned(a.weightKg - prev.weightKg, 1)} kg` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ul className="flex flex-col sm:hidden">
              {list.map((a, i) => {
                const prev = list[i + 1];
                return (
                  <li key={a.id} className="flex flex-col gap-2 border-t border-border px-4 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium tabular-nums">{fmtDateFull(a.date)}</span>
                      {i === 0 && <Badge tone="success">Usada nas metas</Badge>}
                    </div>
                    <p className="type-body-sm tabular-nums text-text-secondary">
                      {fmtNumber(a.weightKg, 1)} kg · {fmtNumber(a.heightM, 2)} m · IMC {fmtNumber(bmi(a.weightKg, a.heightM), 1)}
                      {prev && ` · ${fmtSigned(a.weightKg - prev.weightKg, 1)} kg`}
                    </p>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
      <EditPatientDialog open={editPatientOpen} onClose={() => setEditPatientOpen(false)} patient={patient} />
    </div>
  );
}

function fmtHeightInput(h: number | undefined): string {
  return h == null ? "" : fmtNumber(h, 2);
}
