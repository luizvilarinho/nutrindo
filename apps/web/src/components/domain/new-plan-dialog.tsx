"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { matchesText } from "@/lib/food-search";
import { firstName as firstNameOf, fmtDateShort, fmtKcal, fmtNumber } from "@/lib/format";
import { createPlan, type PlanSource } from "@/lib/mock/actions";
import { currentGoal, getPatient, getPlan, planSummary, resolveMeals, templatesByKind } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import type { Meal, Plan } from "@/lib/mock/types";
import { isPartial } from "@/lib/nutrition";
import { Alert } from "../ui/alert";
import { Avatar, avatarTone } from "../ui/avatar";
import { Button, buttonClasses } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, Input, RadioGroup } from "../ui/input";
import { MacroLabel } from "./macro-label";
import { PlanStatusBadge } from "./plan-status-badge";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Paciente fixo (abre direto na escolha do início). */
  patientId?: string;
  /** Modelo de plano fixo (pede só o paciente e mostra a conferência). */
  templateId?: string;
};

/** Novo plano: paciente → início (em branco, modelo ou plano de outro paciente) → conferência → rascunho. */
export function NewPlanDialog(props: Props) {
  return props.open ? <NewPlanFlow {...props} /> : null;
}

type Step = "paciente" | "origem" | "conferir";
type Origin = "zero" | "modelo" | "plano";

function Choice({ selected, onSelect, children }: { selected: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex min-h-12 w-full items-center gap-4 rounded-sm border px-4 py-2 text-left transition-colors duration-150 ease-out",
        selected ? "border-primary bg-primary-subtle" : "border-border bg-surface hover:bg-surface-muted",
      )}
    >
      {children}
    </button>
  );
}

function signed(n: number, unit: string): string {
  const r = Math.round(n);
  if (r === 0) return `0 ${unit}`;
  return `${r > 0 ? "+" : "−"}${fmtNumber(Math.abs(r))} ${unit}`;
}

function NewPlanFlow({ onClose, patientId: fixedPatient, templateId: fixedTemplate }: Props) {
  const db = useDb();
  const router = useRouter();
  const [patientId, setPatientId] = useState<string | null>(fixedPatient ?? null);
  const [step, setStep] = useState<Step>(fixedPatient ? (fixedTemplate ? "conferir" : "origem") : "paciente");
  const [origin, setOrigin] = useState<Origin>(fixedTemplate ? "modelo" : "zero");
  const [templateId, setTemplateId] = useState<string | null>(fixedTemplate ?? null);
  const [sourcePatientId, setSourcePatientId] = useState<string | null>(null);
  const [sourcePlanId, setSourcePlanId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const patient = patientId ? getPatient(db, patientId) : null;
  const drafts = patientId ? planSummary(db, patientId).drafts : [];
  const template = templateId ? (db.templates.find((t) => t.id === templateId) ?? null) : null;
  const sourcePlan = sourcePlanId ? getPlan(db, sourcePlanId) : null;
  const sourcePatient = sourcePatientId ? getPatient(db, sourcePatientId) : null;

  function create() {
    if (!patientId) return;
    const source: PlanSource =
      origin === "modelo" && templateId
        ? { kind: "modelo", templateId }
        : origin === "plano" && sourcePlanId
          ? { kind: "plano", planId: sourcePlanId }
          : { kind: "zero" };
    const id = createPlan({ patientId, source });
    onClose();
    router.push(`/planos/${id}`);
  }

  function next() {
    if (step === "paciente") {
      setQuery("");
      setStep(fixedTemplate ? "conferir" : "origem");
    } else if (step === "origem") {
      if (origin === "zero") create();
      else setStep("conferir");
    } else create();
  }

  function back() {
    if (step === "conferir") setStep(fixedTemplate ? "paciente" : "origem");
    else if (step === "origem") setStep("paciente");
  }

  const canContinue =
    step === "paciente"
      ? Boolean(patientId)
      : step === "origem"
        ? origin === "zero" || (origin === "modelo" && Boolean(templateId)) || (origin === "plano" && Boolean(sourcePlanId))
        : true;
  const canGoBack = (step === "origem" && !fixedPatient) || (step === "conferir" && !(fixedPatient && fixedTemplate));
  const isLast = step === "conferir" || (step === "origem" && origin === "zero");

  // ---------- passos ----------

  let body: ReactNode = null;

  if (step === "paciente") {
    const list = db.patients.filter((p) => p.active && matchesText(p.name, query));
    body = (
      <>
        <Field label="Paciente">
          <Input type="search" placeholder="Buscar pelo nome" value={query} onChange={(e) => setQuery(e.target.value)} />
        </Field>
        <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
          {list.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum paciente ativo encontrado.</p>}
          {list.map((p) => (
            <Choice key={p.id} selected={p.id === patientId} onSelect={() => setPatientId(p.id)}>
              <Avatar name={p.name} size="sm" tone={avatarTone(p.id)} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium" title={p.name}>
                  {p.name}
                </span>
                <span className="truncate type-body-sm text-text-tertiary">{p.objective || "Sem objetivo informado"}</span>
              </span>
            </Choice>
          ))}
        </div>
      </>
    );
  }

  if (step === "origem" && patient) {
    const planTemplates = templatesByKind(db, "plano").filter((t) => matchesText(`${t.name} ${t.description}`, origin === "modelo" ? query : ""));
    const withPlans = db.patients.filter(
      (p) => p.id !== patient.id && db.plans.some((pl) => pl.patientId === p.id) && matchesText(p.name, origin === "plano" ? query : ""),
    );
    const sourcePlans = sourcePatientId ? db.plans.filter((pl) => pl.patientId === sourcePatientId) : [];
    body = (
      <>
        <p className="type-body-sm text-text-secondary">
          Plano para <span className="font-medium text-text">{patient.name}</span>
        </p>
        {drafts.length > 0 && (
          <Alert
            tone="info"
            action={
              <Link href={`/planos/${drafts[0].id}`} onClick={onClose} className={buttonClasses("secondary", "sm")}>
                Abrir rascunho existente
              </Link>
            }
          >
            {firstNameOf(patient.name)} já tem um rascunho: {drafts[0].title}.
          </Alert>
        )}
        <RadioGroup
          legend="Como começar"
          name="plan-origin"
          value={origin}
          onChange={(v) => {
            setOrigin(v);
            setQuery("");
          }}
          options={[
            { value: "zero", label: "Em branco" },
            { value: "modelo", label: "A partir de modelo" },
            { value: "plano", label: "Duplicar plano de outro paciente" },
          ]}
        />
        {origin === "zero" && !currentGoal(patient) && (
          <Alert
            tone="info"
            action={
              <Link href={`/pacientes/${patient.id}/metas?editar=1`} onClick={onClose} className={buttonClasses("secondary", "sm")}>
                Definir meta primeiro
              </Link>
            }
          >
            {firstNameOf(patient.name)} ainda não tem meta. Você pode criar agora e definir depois.
          </Alert>
        )}
        {origin === "modelo" && (
          <div className="flex flex-col gap-4">
            <Field label="Modelo de plano">
              <Input type="search" placeholder="Buscar modelo" value={query} onChange={(e) => setQuery(e.target.value)} />
            </Field>
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {planTemplates.length === 0 && (
                <p className="type-body-sm text-text-secondary">Nenhum modelo de plano. Crie no construtor, em Salvar como modelo.</p>
              )}
              {planTemplates.map((t) => {
                const totals = resolveMeals(db, t.meals).totals;
                return (
                  <Choice key={t.id} selected={t.id === templateId} onSelect={() => setTemplateId(t.id)}>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium" title={t.name}>
                        {t.name}
                      </span>
                      {t.description && <span className="truncate type-body-sm text-text-tertiary">{t.description}</span>}
                    </span>
                    <span className="shrink-0 type-body-sm tabular-nums text-text-secondary">
                      {t.meals.length} refeições · {fmtKcal(totals.totals.kcal)}
                      {isPartial(totals.missing, "kcal") && " parcial"}
                    </span>
                  </Choice>
                );
              })}
            </div>
          </div>
        )}
        {origin === "plano" && !sourcePatient && (
          <div className="flex flex-col gap-4">
            <Field label="Paciente de origem">
              <Input type="search" placeholder="Buscar pelo nome" value={query} onChange={(e) => setQuery(e.target.value)} />
            </Field>
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {withPlans.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum outro paciente com plano.</p>}
              {withPlans.map((p) => (
                <Choice
                  key={p.id}
                  selected={false}
                  onSelect={() => {
                    setSourcePatientId(p.id);
                    setSourcePlanId(null);
                  }}
                >
                  <Avatar name={p.name} size="sm" tone={avatarTone(p.id)} />
                  <span className="truncate font-medium" title={p.name}>
                    {p.name}
                  </span>
                </Choice>
              ))}
            </div>
          </div>
        )}
        {origin === "plano" && sourcePatient && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <p className="type-body-sm">
                Planos de <span className="font-medium">{sourcePatient.name}</span>
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSourcePatientId(null);
                  setSourcePlanId(null);
                }}
              >
                Trocar paciente
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              {sourcePlans.map((pl) => (
                <Choice key={pl.id} selected={pl.id === sourcePlanId} onSelect={() => setSourcePlanId(pl.id)}>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium" title={pl.title}>
                      {pl.title}
                    </span>
                    <span className="type-body-sm tabular-nums text-text-tertiary">
                      {pl.publishedAt ? `Publicado em ${fmtDateShort(pl.publishedAt)}` : `Editado em ${fmtDateShort(pl.updatedAt)}`} ·{" "}
                      {fmtKcal(resolveMeals(db, pl.meals).totals.totals.kcal)}
                    </span>
                  </span>
                  <PlanStatusBadge status={planBadge(pl)} />
                </Choice>
              ))}
            </div>
          </div>
        )}
      </>
    );
  }

  if (step === "conferir" && patient) {
    const meals: Meal[] = origin === "modelo" ? (template?.meals ?? []) : (sourcePlan?.meals ?? []);
    const sourceName = origin === "modelo" ? `Modelo: ${template?.name ?? ""}` : `Plano de origem: ${sourcePlan?.title ?? ""}`;
    const totals = resolveMeals(db, meals).totals;
    const goal = currentGoal(patient);
    const firstName = firstNameOf(patient.name);
    const rows: { key: "kcal" | "proteinG" | "carbsG" | "fatG"; value: number; goal: number | null; unit: string }[] = [
      { key: "kcal", value: totals.totals.kcal, goal: goal?.kcal ?? null, unit: "kcal" },
      { key: "proteinG", value: totals.totals.proteinG, goal: goal?.proteinG ?? null, unit: "g" },
      { key: "carbsG", value: totals.totals.carbsG, goal: goal?.carbsG ?? null, unit: "g" },
      { key: "fatG", value: totals.totals.fatG, goal: goal?.fatG ?? null, unit: "g" },
    ];
    const hasGuidance = meals.some((m) => m.notes) || (origin === "modelo" ? Boolean(template?.generalNotes) : Boolean(sourcePlan?.generalNotes));
    const restrictions = patient.anamnesis?.restrictions;
    body = (
      <>
        <p className="type-body-sm text-text-secondary">
          {sourceName} → <span className="font-medium text-text">{patient.name}</span>
        </p>
        <div className="overflow-x-auto rounded-sm border border-border">
          <table className="w-full type-body-sm">
            <thead className="bg-surface-muted text-text-secondary">
              <tr>
                <th scope="col" className="h-10 px-4 text-left font-medium">
                  &nbsp;
                </th>
                <th scope="col" className="px-4 text-right font-medium">
                  {origin === "modelo" ? "Modelo" : "Origem"}
                </th>
                <th scope="col" className="px-4 text-right font-medium">
                  Meta de {firstName}
                </th>
                <th scope="col" className="px-4 text-right font-medium">
                  Diferença
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-border">
                  <th scope="row" className="h-10 px-4 text-left font-medium">
                    {r.key === "kcal" ? "Energia" : <MacroLabel macro={r.key} size="md" />}
                  </th>
                  <td className="px-4 text-right tabular-nums">
                    {fmtNumber(Math.round(r.value))} {r.unit}
                  </td>
                  <td className="px-4 text-right tabular-nums">{r.goal == null ? "—" : `${fmtNumber(r.goal)} ${r.unit}`}</td>
                  <td className="px-4 text-right tabular-nums text-text-secondary">{r.goal == null ? "—" : signed(r.value - r.goal, r.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isPartial(totals.missing) && (
          <Alert tone="warning">Totais parciais: alguns alimentos não têm todos os nutrientes informados.</Alert>
        )}
        <p className="type-body-sm text-text-secondary">
          São copiados refeições, alimentos, quantidades, substituições, opções e orientações, sem ajuste automático.{" "}
          {goal ? `A meta é a de ${firstName}.` : `${firstName} ainda não tem meta definida.`} O plano entra como rascunho e{" "}
          {firstName} não vê nada até você publicar.
        </p>
        {origin === "plano" && sourcePatient && hasGuidance && (
          <Alert tone="warning">As orientações foram escritas para {firstNameOf(sourcePatient.name)}. Revise antes de publicar.</Alert>
        )}
        {restrictions && (
          <Alert tone="info" title={`Restrições e alergias de ${firstName}`}>
            {restrictions}
          </Alert>
        )}
      </>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Novo plano"
      size="lg"
      footer={
        <>
          {canGoBack && (
            <Button variant="secondary" onClick={back}>
              Voltar
            </Button>
          )}
          <Button variant="primary" onClick={next} disabled={!canContinue}>
            {isLast ? "Criar rascunho" : "Continuar"}
          </Button>
        </>
      }
    >
      {body}
    </Dialog>
  );
}

function planBadge(plan: Plan) {
  if (plan.status === "publicado") return plan.firstOpenedAt ? "publicado" : "nao-lido";
  return plan.status;
}
