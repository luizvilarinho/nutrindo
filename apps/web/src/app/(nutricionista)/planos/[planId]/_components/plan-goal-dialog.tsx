"use client";

import Link from "next/link";
import { useState } from "react";
import { MacroFields } from "@/components/domain/macro-fields";
import { MacroLabel } from "@/components/domain/macro-label";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { fmtDateFull, fmtDateShort, fmtKcal, fmtNutrient } from "@/lib/format";
import {
  goalFiberError,
  goalKcalError,
  MACRO_KEYS,
  macrosForKcal,
  macrosFromGoal,
  roundGoalFiber,
  roundGoalKcal,
  type GoalValues,
  type MacroDraft,
  parseDecimal,
  type Patient,
  type Plan,
} from "@nutrindo/core";
import { currentGoal, latestAssessment } from "../../../pacientes/[id]/_lib/patient";
import { useBuilder } from "./builder-context";

type Props = { open: boolean; onClose: () => void; plan: Plan; patient: Patient | null; readOnly: boolean };

export function PlanGoalDialog(props: Props) {
  return props.open ? <PlanGoalFlow {...props} /> : null;
}

type Key = "kcal" | "fiberG";

const READ_FIELDS = [
  { key: "proteinG", label: "Proteína (g)" },
  { key: "carbsG", label: "Carboidrato (g)" },
  { key: "fatG", label: "Gordura (g)" },
  { key: "fiberG", label: "Fibra (g)" },
] as const;

function toText(n: number | null | undefined): string {
  return n == null ? "" : String(Math.round(n * 10) / 10).replace(".", ",");
}

function PlanGoalFlow({ onClose, plan, patient, readOnly }: Props) {
  const { setGoal, syncGoal } = useBuilder();
  const [saving, setSaving] = useState(false);
  const goal = plan.goal;
  const patientGoal = patient ? currentGoal(patient) : null;
  const inherited = goal?.inheritedFromGoalId ? patient?.goals.find((g) => g.id === goal.inheritedFromGoalId) : undefined;
  const weight = goal?.referenceWeightKg ?? (patient ? (latestAssessment(patient)?.weightKg ?? null) : null);
  const [values, setValues] = useState<Record<Key, string>>(() => ({
    kcal: toText(goal?.kcal),
    fiberG: toText(goal?.fiberG),
  }));
  const [macroDraft, setMacroDraft] = useState<MacroDraft>(() => macrosFromGoal(goal));
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});

  const kcalParsed = parseDecimal(values.kcal);
  const kcal = kcalParsed == null || Number.isNaN(kcalParsed) ? null : kcalParsed;
  const kcalOk = kcal != null && goalKcalError(kcal) === null;
  const macros = kcalOk ? macrosForKcal(macroDraft, kcal) : macroDraft.macros;

  const origin = !goal
    ? "Este plano ainda não tem meta."
    : goal.editedInPlan
      ? "Meta própria deste plano."
      : `Copiada da meta do paciente de ${fmtDateShort(inherited?.createdAt ?? goal.createdAt)}.`;

  /** Grava no servidor; o diálogo só fecha se deu certo (o construtor avisa a falha). */
  function run(action: () => Promise<boolean>) {
    if (saving) return;
    setSaving(true);
    void action().then((ok) => {
      setSaving(false);
      if (ok) onClose();
    });
  }

  function save() {
    const next: Partial<Record<Key, string>> = {};
    const kcalError = goalKcalError(kcalParsed);
    if (kcalError) next.kcal = kcalError;
    const fiber = parseDecimal(values.fiberG);
    const fiberError = goalFiberError(fiber);
    if (fiberError) next.fiberG = fiberError;
    setErrors(next);
    if (Object.keys(next).length || kcal == null) return;
    const keepFormula = goal && goal.kcal === roundGoalKcal(kcal) && goal.source === "formula";
    const { proteinG, carbsG, fatG } = macros;
    const values2: GoalValues = {
      kcal: roundGoalKcal(kcal),
      proteinG: proteinG?.g ?? null,
      carbsG: carbsG?.g ?? null,
      fatG: fatG?.g ?? null,
      fiberG: roundGoalFiber(fiber),
      macroInputMode: "pct",
      macroPct: proteinG && carbsG && fatG ? { proteinG: proteinG.pct, carbsG: carbsG.pct, fatG: fatG.pct } : undefined,
      referenceWeightKg: weight,
      source: keepFormula ? "formula" : "manual",
      formula: keepFormula ? goal.formula : undefined,
    };
    run(() => setGoal(values2));
  }

  if (readOnly) {
    return (
      <Dialog open onClose={onClose} title="Meta do plano" description={goal ? `Meta de ${fmtDateFull(goal.createdAt)}` : undefined} footer={<Button onClick={onClose}>Fechar</Button>}>
        {goal ? (
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 type-body-sm">
            <dt className="text-text-secondary">Energia</dt>
            <dd className="text-right tabular-nums text-text">{fmtKcal(goal.kcal)}</dd>
            {READ_FIELDS.map(({ key, label }) => (
              <div key={key} className="contents">
                <dt className="text-text-secondary">
                  {key === "fiberG" ? (
                    label
                  ) : (
                    <MacroLabel macro={key} size="md">
                      {label}
                    </MacroLabel>
                  )}
                </dt>
                <dd className="text-right tabular-nums text-text">{fmtNutrient(goal[key], 1)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="type-body-sm text-text-secondary">Este plano foi publicado sem meta.</p>
        )}
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Meta do plano"
      description="Esta meta vale só para este plano."
      placement="bottom"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save} disabled={saving}>
            Salvar meta do plano
          </Button>
        </>
      }
    >
      <p className="type-body-sm text-text-secondary">{origin}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          disabled={!patientGoal || saving}
          onClick={() => run(syncGoal)}
        >
          Usar a meta atual do paciente
        </Button>
        <span className="type-body-sm text-text-tertiary">
          {patientGoal ? `${fmtKcal(patientGoal.kcal)}, definida em ${fmtDateShort(patientGoal.createdAt)}` : "Paciente sem meta definida"}
        </span>
      </div>
      <Field label="Meta de energia (kcal)" required error={errors.kcal} className="sm:max-w-[240px]">
        <Input inputMode="decimal" value={values.kcal} onChange={(e) => setValues((v) => ({ ...v, kcal: e.target.value }))} />
      </Field>
      <div className="flex flex-col gap-4">
        <h3 className="type-body-sm font-semibold text-text">Macronutrientes</h3>
        <MacroFields kcal={kcalOk ? kcal : null} value={macroDraft} onChange={setMacroDraft} weightKg={weight} />
        {MACRO_KEYS.every((k) => macros[k] == null) && (
          <p className="type-body-sm text-text-tertiary">Sem edição, os macros ficam como &ldquo;não definidos&rdquo; e não são comparados no painel de totais.</p>
        )}
      </div>
      <Field label="Fibra (g)" error={errors.fiberG} hint="Opcional. Fica fora da soma de kcal." className="sm:max-w-[240px]">
        <Input inputMode="decimal" value={values.fiberG} onChange={(e) => setValues((v) => ({ ...v, fiberG: e.target.value }))} />
      </Field>
      {patient && (
        <Link href={`/pacientes/${patient.id}/metas`} className="self-start type-body-sm font-medium text-primary hover:underline">
          Calcular por fórmula na aba Metas
        </Link>
      )}
    </Dialog>
  );
}
