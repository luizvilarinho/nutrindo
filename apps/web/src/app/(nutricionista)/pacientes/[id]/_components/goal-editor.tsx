"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { MacroFields } from "@/components/domain/macro-fields";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { fmtDateFull, fmtDateShort, fmtNumber } from "@/lib/format";
import {
  ACTIVITY_FACTORS,
  ADJUSTMENT_MAX,
  ADJUSTMENT_WARN_PCT,
  ASSESSMENT_MAX_DAYS,
  ENERGY_FORMULA_LABELS,
  FACTOR_MAX,
  FACTOR_MIN,
  KCAL_PER_KG,
  MACRO_KEYS,
  bmrKcal,
  energyPlan,
  formulaInputs,
  goalFiberError,
  goalKcalError,
  macrosForKcal,
  macrosFromGoal,
  parseDecimal,
  roundGoalFiber,
  roundGoalKcal,
  suggestedMacros,
  type EnergyFormulaMethod,
  type GoalValues,
  type MacroDraft,
  type Patient,
  type PatientGoal,
} from "@nutrindo/core";
import { useSaveGoal } from "@/lib/api/clinical";
import { errorMessage } from "@/lib/api/errors";
import { ACTIVITY_HINTS, fmtFactor, fmtSigned, parseSigned, toInputText } from "../_lib/energy";
import { latestAssessment } from "../_lib/patient";
import { EditPatientDialog } from "./patient-dialogs";

type EnergyMode = "formula" | "manual";

type Form = {
  energyMode: EnergyMode;
  method: EnergyFormulaMethod;
  /** Valor do fator ("1.55") ou "outro". */
  activity: string;
  customFactor: string;
  adjustment: string;
  kcalText: string;
  /** As kcal acompanham a sugestão da fórmula até serem digitadas. */
  follows: boolean;
  macros: MacroDraft;
  /** Meta nova: os macros seguem a sugestão (e as kcal) até a primeira edição. */
  macrosFollow: boolean;
  fiber: string;
};

type Warning = { text: string; action?: ReactNode };

const PRESETS = ACTIVITY_FACTORS.map((a) => String(a.value));

const ADJUSTMENT_CHIPS = [
  { value: -500, label: "−500" },
  { value: -300, label: "−300" },
  { value: 0, label: "Manter" },
  { value: 300, label: "+300" },
  { value: 500, label: "+500" },
];

/** Texto do ajuste para o campo, sem separador de milhar ("−400", "+300", "0"). */
function signedInput(n: number): string {
  if (n === 0) return "0";
  return `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}`;
}

function valid(n: number | null): n is number {
  return n != null && !Number.isNaN(n);
}

/** Mesmos valores e a mesma origem da meta salva: salvar só criaria uma versão igual. */
function sameGoal(a: GoalValues, b: GoalValues): boolean {
  const key = (g: GoalValues) => [
    g.kcal,
    g.proteinG,
    g.carbsG,
    g.fatG,
    g.fiberG,
    g.macroPct?.proteinG,
    g.macroPct?.carbsG,
    g.macroPct?.fatG,
    g.referenceWeightKg,
    g.source,
    // Fórmula inteira (idade, sexo, TMB, GET...). Chaves ordenadas: o banco (jsonb) devolve em outra ordem.
    g.formula ? Object.entries(g.formula).sort(([x], [y]) => (x < y ? -1 : 1)) : null,
  ];
  return JSON.stringify(key(a)) === JSON.stringify(key(b));
}

/** Dados da fórmula a partir do cadastro e da avaliação mais recente. */
function patientFormulaInputs(patient: Patient) {
  return formulaInputs({ assessment: latestAssessment(patient), sex: patient.sex, birthDate: patient.birthDate, now: new Date() });
}

function initialForm(patient: Patient, initial: PatientGoal | null, recalc: boolean): Form {
  const inputs = patientFormulaInputs(patient);
  const f = initial?.formula;
  const factor = f ? String(f.activityFactor) : "1.55";
  return {
    energyMode: inputs.ok && (recalc || !initial || initial.source === "formula") ? "formula" : "manual",
    method: f?.method ?? "mifflin",
    activity: PRESETS.includes(factor) ? factor : "outro",
    customFactor: PRESETS.includes(factor) ? "" : fmtFactor(Number(factor)),
    adjustment: f ? signedInput(f.adjustmentKcal) : "0",
    kcalText: initial ? String(Math.round(initial.kcal)) : "",
    follows: recalc || !initial,
    macros: macrosFromGoal(initial),
    macrosFollow: !initial,
    fiber: initial?.fiberG != null ? toInputText(initial.fiberG, "g") : "",
  };
}

type Props = {
  patient: Patient;
  initial: PatientGoal | null;
  /** Abre em modo fórmula com a avaliação mais recente, seguindo a sugestão. */
  recalc: boolean;
  onSaved: () => void;
  onCancel: () => void;
};

/** Editor da meta: energia (fórmula ou digitada) e macros em g e % das kcal. Salvar cria uma nova versão. */
export function GoalEditor({ patient, initial, recalc, onSaved, onCancel }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [start] = useState(() => initialForm(patient, initial, recalc));
  const [form, setForm] = useState<Form>(start);
  const [submitted, setSubmitted] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [editPatientOpen, setEditPatientOpen] = useState(false);
  const save = useSaveGoal();
  const toast = useToast();

  const base = `/pacientes/${patient.id}`;
  const inputs = patientFormulaInputs(patient);
  const latest = latestAssessment(patient);
  const weightKg = latest?.weightKg ?? null;

  // ---------- energia ----------
  const formulaOn = form.energyMode === "formula" && inputs.ok;
  const factor = form.activity === "outro" ? parseDecimal(form.customFactor) : Number(form.activity);
  const factorOk = valid(factor) && factor >= FACTOR_MIN && factor <= FACTOR_MAX;
  const adjRaw = parseSigned(form.adjustment);
  const adjOk = adjRaw === null || (valid(adjRaw) && Number.isInteger(adjRaw) && Math.abs(adjRaw) <= ADJUSTMENT_MAX);
  const adj = adjOk && adjRaw !== null ? adjRaw : 0;
  const bmr = inputs.ok ? bmrKcal(form.method, inputs) : null;
  const energy = bmr != null && factorOk ? { ...energyPlan(bmr, factor, adj), factor } : null;
  const suggested = energy ? Math.round(energy.suggestedKcal) : null;
  const kcalShown = formulaOn && form.follows && suggested != null ? String(suggested) : form.kcalText;
  const kcal = parseDecimal(kcalShown);
  const kcalError = goalKcalError(kcal);
  const kcalOk = valid(kcal) && kcalError === null;
  const kcalRef = kcalOk ? kcal : null;

  // ---------- macros ----------
  const suggesting = form.macrosFollow && kcalRef != null;
  const macroDraft: MacroDraft = suggesting ? { macros: suggestedMacros(kcalRef, weightKg), kcal: kcalRef } : form.macros;
  const macros = kcalRef != null ? macrosForKcal(macroDraft, kcalRef) : macroDraft.macros;
  const fiber = parseDecimal(form.fiber);

  // ---------- erros (bloqueiam) ----------
  const errors: Record<string, string> = {};
  if (form.energyMode === "formula" && inputs.ok) {
    if (form.activity === "outro" && !factorOk) errors.customFactor = "Use um fator entre 1,00 e 2,50.";
    if (!adjOk) errors.adjustment = "Use um número inteiro entre −1.500 e +1.500.";
  }
  if (kcalError) errors.kcal = kcalError;
  if (MACRO_KEYS.every((k) => macros[k] === null)) errors.macros = "Informe ao menos um macronutriente.";
  const fiberError = goalFiberError(fiber);
  if (fiberError) errors.fiber = fiberError;
  const shown = submitted ? errors : {};

  // ---------- ações ----------
  function update(patch: Partial<Form>) {
    setForm((f) => ({ ...f, ...patch }));
  }

  function changeEnergyMode(next: EnergyMode) {
    if (next === "manual") update({ energyMode: next, kcalText: kcalShown, follows: false });
    else update({ energyMode: next, follows: form.kcalText === "" ? true : form.follows });
  }

  // Os dados que faltavam para a fórmula chegaram (ex.: "Editar dados"): passa sozinho para "Calcular por fórmula".
  const [formulaReady, setFormulaReady] = useState(inputs.ok);
  if (formulaReady !== inputs.ok) {
    setFormulaReady(inputs.ok);
    if (inputs.ok && form.energyMode === "manual") changeEnergyMode("formula");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending) return;
    setSubmitted(true);
    const order = ["customFactor", "adjustment", "kcal", "fiber"];
    const first = order.find((k) => errors[k]) ?? (errors.macros ? "proteinG-pct" : null);
    if (first || !kcalOk) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first ?? "kcal"}"]`)?.focus();
      return;
    }
    const { proteinG, carbsG, fatG } = macros;
    const values: GoalValues = {
      kcal: roundGoalKcal(kcal),
      proteinG: proteinG?.g ?? null,
      carbsG: carbsG?.g ?? null,
      fatG: fatG?.g ?? null,
      fiberG: roundGoalFiber(fiber),
      macroInputMode: "pct",
      macroPct: proteinG && carbsG && fatG ? { proteinG: proteinG.pct, carbsG: carbsG.pct, fatG: fatG.pct } : undefined,
      referenceWeightKg: weightKg,
      source: formulaOn && energy ? "formula" : "manual",
    };
    if (formulaOn && energy && inputs.ok && bmr != null) {
      values.formula = {
        method: form.method,
        assessmentId: inputs.assessment.id,
        assessmentDate: inputs.assessment.date,
        weightKg: inputs.weightKg,
        heightM: inputs.heightM,
        ageYears: inputs.ageYears,
        sex: inputs.sex,
        activityFactor: energy.factor,
        adjustmentKcal: adj,
        bmrKcal: bmr,
        teeKcal: energy.teeKcal,
        suggestedKcal: energy.suggestedKcal,
      };
    }
    if (initial && sameGoal(values, initial)) {
      toast("Nenhuma alteração na meta.");
      onCancel();
      return;
    }
    save.mutate({ patientId: patient.id, values }, { onSuccess: onSaved });
  }

  function cancel() {
    if (JSON.stringify(form) !== JSON.stringify(start)) setDiscardOpen(true);
    else onCancel();
  }

  // ---------- avisos (não bloqueiam) ----------
  const energyWarnings: Warning[] = [];
  if (formulaOn && inputs.ok) {
    if (inputs.ageYears < 18) energyWarnings.push({ text: "As fórmulas disponíveis foram desenvolvidas para adultos." });
    if (inputs.daysOld > ASSESSMENT_MAX_DAYS) {
      energyWarnings.push({
        text: `O peso usado é de ${fmtDateShort(inputs.assessment.date)}, há ${inputs.daysOld} dias.`,
        action: (
          <Link href={`${base}/avaliacoes`} className={buttonClasses("secondary", "sm")}>
            Registrar avaliação
          </Link>
        ),
      });
    }
    if (bmr != null && kcalOk && kcal < bmr) energyWarnings.push({ text: `Meta abaixo da TMB estimada (${fmtNumber(Math.round(bmr))} kcal).` });
    if (energy && Math.abs((adj / energy.teeKcal) * 100) > ADJUSTMENT_WARN_PCT) {
      energyWarnings.push({ text: `Ajuste de ${fmtSigned((adj / energy.teeKcal) * 100)}% do gasto total.` });
    }
  }

  const factorHint = valid(factor) ? ACTIVITY_HINTS[factor] : undefined;
  const missingSexOrBirth = !inputs.ok && (!patient.sex || !patient.birthDate);

  return (
    <Card as="div">
      <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-8">
        <h2 className="type-h4">{initial ? "Editar meta" : "Definir meta"}</h2>

        {/* ---------- Energia ---------- */}
        <section aria-labelledby="meta-energia" className="flex flex-col gap-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <h3 id="meta-energia" className="type-body font-semibold">
              Energia
            </h3>
            <Segmented
              label="Como definir a energia"
              full
              className="sm:w-auto"
              value={form.energyMode}
              onChange={changeEnergyMode}
              options={[
                {
                  value: "formula",
                  label: "Calcular por fórmula",
                  disabled: !inputs.ok,
                  reason: inputs.ok ? undefined : inputs.missing.join(" "),
                },
                { value: "manual", label: "Digitar" },
              ]}
            />
          </div>

          {!inputs.ok && (
            <Alert
              tone="warning"
              action={
                <>
                  {!latest && (
                    <Link href={`${base}/avaliacoes`} className={buttonClasses("secondary", "sm")}>
                      Ir para Avaliações
                    </Link>
                  )}
                  {missingSexOrBirth && (
                    <Button variant="secondary" size="sm" onClick={() => setEditPatientOpen(true)}>
                      Editar dados
                    </Button>
                  )}
                </>
              }
            >
              {inputs.missing.join(" ")} Enquanto isso, digite a meta de energia.
            </Alert>
          )}

          {formulaOn && inputs.ok && (
            <>
              <div className="flex flex-col gap-2 rounded-sm bg-surface-muted px-4 py-4 type-body-sm">
                <span className="font-medium">Dados usados</span>
                <span className="tabular-nums">
                  Peso {fmtNumber(inputs.weightKg, 1)} kg · Altura {fmtNumber(inputs.heightM, 2)} m · {inputs.ageYears} anos ·{" "}
                  {inputs.sex === "F" ? "Feminino" : "Masculino"}
                </span>
                <span className="text-text-secondary">
                  Avaliação de {fmtDateFull(inputs.assessment.date)} ·{" "}
                  <Link href={`${base}/avaliacoes`} className="font-medium text-primary hover:underline">
                    Atualizar em Avaliações
                  </Link>
                </span>
              </div>
              <div className="grid gap-6 sm:grid-cols-2">
                <Field label="Fórmula">
                  <Select name="method" value={form.method} onChange={(e) => update({ method: e.target.value as EnergyFormulaMethod })}>
                    <option value="mifflin">{ENERGY_FORMULA_LABELS.mifflin} (1990)</option>
                    <option value="harris1984">{ENERGY_FORMULA_LABELS.harris1984}</option>
                    <option value="harris1919">{ENERGY_FORMULA_LABELS.harris1919}</option>
                  </Select>
                </Field>
                <Field label="Nível de atividade" hint={form.activity === "outro" ? undefined : factorHint}>
                  <Select name="activity" value={form.activity} onChange={(e) => update({ activity: e.target.value })}>
                    {ACTIVITY_FACTORS.map((a) => (
                      <option key={a.value} value={String(a.value)}>
                        {a.label} · {fmtFactor(a.value)}
                      </option>
                    ))}
                    <option value="outro">Outro valor</option>
                  </Select>
                </Field>
                {form.activity === "outro" && (
                  <Field label="Fator" error={shown.customFactor} hint="Entre 1,00 e 2,50">
                    <Input
                      name="customFactor"
                      inputMode="decimal"
                      placeholder="1,45"
                      value={form.customFactor}
                      onChange={(e) => update({ customFactor: e.target.value })}
                    />
                  </Field>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <Field
                  label="Ajuste para o objetivo (kcal)"
                  error={shown.adjustment}
                  hint={
                    energy && adj !== 0
                      ? `${fmtSigned((adj / energy.teeKcal) * 100)}% do gasto total · cerca de ${fmtSigned((adj * 7) / KCAL_PER_KG, 1)} kg por semana (estimativa de 7.700 kcal por kg)`
                      : "Negativo para déficit, positivo para superávit."
                  }
                >
                  <Input
                    name="adjustment"
                    className="sm:max-w-[200px]"
                    value={form.adjustment}
                    onChange={(e) => update({ adjustment: e.target.value })}
                  />
                </Field>
                <div role="group" aria-label="Atalhos de ajuste" className="flex flex-wrap gap-2">
                  {ADJUSTMENT_CHIPS.map((c) => {
                    const on = adjOk && adj === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => update({ adjustment: signedInput(c.value) })}
                        className={cn(
                          "h-12 rounded-sm border px-4 type-button tabular-nums transition-colors duration-150 ease-out sm:h-8 sm:px-2",
                          on
                            ? "border-primary bg-primary-subtle text-green-800"
                            : "border-border-strong bg-surface text-text-secondary hover:bg-surface-muted hover:text-text",
                        )}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <dl className="flex flex-col gap-2 border-y border-border py-4 type-body-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-secondary">Taxa metabólica basal (TMB)</dt>
                  <dd className="tabular-nums">{bmr != null ? `${fmtNumber(Math.round(bmr))} kcal` : "—"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-text-secondary">Gasto energético total (GET)</dt>
                  <dd className="tabular-nums">
                    {energy ? (
                      <>
                        <span className="text-text-tertiary">× {fmtFactor(energy.factor)} </span>
                        {fmtNumber(Math.round(energy.teeKcal))} kcal
                      </>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="font-medium">Sugestão</dt>
                  <dd className="font-semibold tabular-nums">
                    {suggested != null ? (
                      <>
                        {adj !== 0 && <span className="font-normal text-text-tertiary">{fmtSigned(adj).replace(/^([+−])/, "$1 ")} </span>}
                        {fmtNumber(suggested)} kcal
                      </>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              </dl>
            </>
          )}

          <Field
            label="Meta de energia (kcal)"
            required
            error={shown.kcal}
            hint={
              formulaOn && suggested != null && kcalShown !== String(suggested) ? (
                <span className="flex flex-wrap items-center gap-2">
                  Diferente da sugestão ({fmtNumber(suggested)} kcal)
                  <button type="button" className="font-medium text-primary hover:underline" onClick={() => update({ follows: true })}>
                    Usar sugestão
                  </button>
                </span>
              ) : undefined
            }
          >
            <Input
              name="kcal"
              inputMode="numeric"
              className="sm:max-w-[200px]"
              value={kcalShown}
              onChange={(e) => update({ kcalText: e.target.value, follows: false })}
            />
          </Field>
          <Warnings items={energyWarnings} />
        </section>

        {/* ---------- Macronutrientes ---------- */}
        <section aria-labelledby="meta-macros" className="flex flex-col gap-6 border-t border-border pt-8">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="meta-macros" className="type-body font-semibold">
                Macronutrientes
              </h3>
              {suggesting && <Badge tone="info">Sugestão</Badge>}
            </div>
            {suggesting && (
              <p className="type-body-sm text-text-secondary">
                {weightKg ? "Proteína 1,6 g/kg" : "Proteína 20%"} e gordura 30% das kcal; o carboidrato completa. Edite para ajustar.
              </p>
            )}
          </div>
          <MacroFields kcal={kcalRef} value={macroDraft} onChange={(macros) => update({ macros, macrosFollow: false })} weightKg={weightKg} />
          {shown.macros && <p className="type-body-sm text-danger">{shown.macros}</p>}
          <div className="flex flex-col gap-2 type-body-sm text-text-tertiary">
            <p>Referência (AMDR): carboidrato 45–65%, proteína 10–35%, gordura 20–35%.</p>
            {weightKg && latest && (
              <p>
                g/kg calculado com {fmtNumber(weightKg, 1)} kg ({fmtDateShort(latest.date)})
              </p>
            )}
          </div>
          <Field label="Fibra (g)" error={shown.fiber} hint="Opcional. Fica fora da soma de kcal." className="sm:max-w-[240px]">
            <Input name="fiber" inputMode="decimal" value={form.fiber} onChange={(e) => update({ fiber: e.target.value })} />
          </Field>
        </section>

        <div className="flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="type-body-sm text-text-secondary">Planos já criados mantêm a meta deles. Novos planos começam com esta meta.</p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="secondary" onClick={cancel}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" disabled={save.isPending}>
              {save.isPending ? "Salvando…" : "Salvar meta"}
            </Button>
          </div>
        </div>
        {save.isError && <Alert tone="danger">{errorMessage(save.error, "Não foi possível salvar. Tente de novo.")}</Alert>}
      </form>

      <ConfirmDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Descartar as alterações da meta?"
        description="O que você digitou não será salvo."
        confirmLabel="Descartar"
        tone="danger"
        onConfirm={onCancel}
      />
      <EditPatientDialog open={editPatientOpen} onClose={() => setEditPatientOpen(false)} patient={patient} />
    </Card>
  );
}

function Warnings({ items }: { items: Warning[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {items.map((w) => (
        <Alert key={w.text} tone="warning" action={w.action}>
          {w.text}
        </Alert>
      ))}
    </div>
  );
}
