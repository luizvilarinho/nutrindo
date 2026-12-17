"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NewPlanDialog } from "@/components/domain/new-plan-dialog";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { usePatient } from "@/lib/api/patients";
import { firstName as firstNameOf, fmtDateFull, fmtDateShort, fmtGrams, fmtKcal, fmtNumber } from "@/lib/format";
import { goalWeight, type Patient, type PatientGoal, type PlanHeader } from "@nutrindo/core";
import { fmtFactor, goalOriginText } from "../_lib/energy";
import { draftsWithOldGoal } from "../_lib/goal-drafts";
import { currentGoal, latestAssessment } from "../_lib/patient";
import { GoalEditor } from "./goal-editor";
import { GoalMacroList } from "./goal-macros";
import { TabSkeleton } from "./tab-skeleton";

type Editing = null | "edit" | "recalc";

const GOAL_CARD_ID = "meta-atual-cartao";

/** Ao fechar o editor, o foco volta para a meta (o editor desmonta e o foco se perderia). */
function focusGoal() {
  requestAnimationFrame(() => document.getElementById(GOAL_CARD_ID)?.focus());
}

const HISTORY_PAGE = 5;

/** `startEditing`: abre o editor ao chegar (recalcular, se já houver meta). */
export function GoalsTab({ patientId, startEditing = false }: { patientId: string; startEditing?: boolean }) {
  const query = usePatient(patientId);
  const loaded = query.data?.patient;
  // A aba só aparece depois que o cabeçalho carregou o paciente (mesma consulta em cache).
  const [editing, setEditing] = useState<Editing>(() => (startEditing && loaded ? (currentGoal(loaded) ? "recalc" : "edit") : null));
  const [saved, setSaved] = useState(false);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const toast = useToast();
  if (!query.data) return query.isPending ? <TabSkeleton /> : null;

  const { patient, overview } = query.data;
  const goal = currentGoal(patient);
  const { current, drafts, history } = overview.plans;
  const plans = [...(current ? [current] : []), ...drafts, ...history];
  const latest = latestAssessment(patient);
  const outdatedDrafts = draftsWithOldGoal(drafts, goal);
  const firstName = firstNameOf(patient.name);

  function open(mode: Exclude<Editing, null>) {
    setEditing(mode);
    setSaved(false);
  }

  let main;
  if (editing) {
    main = (
      <GoalEditor
        key={editing}
        patient={patient}
        initial={goal}
        recalc={editing === "recalc"}
        onCancel={() => {
          setEditing(null);
          clearEditParam();
          focusGoal();
        }}
        onSaved={() => {
          setEditing(null);
          clearEditParam();
          setSaved(true);
          toast("Meta salva.");
          focusGoal();
        }}
      />
    );
  } else if (!goal) {
    main = (
      <Card>
        <EmptyState
          compact
          title="Meta ainda não definida"
          description="Defina as kcal e os macros para comparar com os planos."
          actions={
            <Button variant="primary" onClick={() => open("edit")}>
              Definir meta
            </Button>
          }
        />
      </Card>
    );
  } else {
    const newerAssessment =
      goal.source === "formula" && goal.formula && latest && latest.id !== goal.formula.assessmentId && latest.date >= goal.formula.assessmentDate
        ? latest
        : null;
    const planGoal = current?.goal ?? null;
    const planUsesOther = Boolean(current && planGoal && (planGoal.editedInPlan || planGoal.inheritedFromGoalId !== goal.id));
    const planGoalSource = planGoal ? patient.goals.find((g) => g.id === planGoal.inheritedFromGoalId) : undefined;

    main = (
      <Card id={GOAL_CARD_ID} tabIndex={-1} aria-labelledby="meta-atual">
        <CardHeader
          id="meta-atual"
          title="Meta atual"
          description={`Definida em ${fmtDateFull(goal.createdAt)} · Valores estimados`}
          action={
            <Button variant="secondary" onClick={() => open("edit")}>
              Editar meta
            </Button>
          }
        />
        <p className="type-h3 tabular-nums">{fmtKcal(goal.kcal)}</p>
        <GoalMacroList goal={goal} weightKg={goalWeight(goal, latestAssessment(patient)?.weightKg ?? null)} className="sm:max-w-[480px]" />
        <p className="type-body-sm">
          <span className="text-text-secondary">Fibra </span>
          <span className="tabular-nums">{goal.fiberG != null ? fmtGrams(goal.fiberG, 0) : "não definida"}</span>
        </p>
        <p className="border-t border-border pt-4 type-body-sm text-text-secondary">{goalOriginText(goal)}</p>
        {newerAssessment && (
          <Alert
            tone="info"
            action={
              <Button variant="secondary" size="sm" onClick={() => open("recalc")}>
                Recalcular
              </Button>
            }
          >
            Há uma avaliação mais recente ({fmtDateShort(newerAssessment.date)}, {fmtNumber(newerAssessment.weightKg, 1)} kg). A meta usa o peso de{" "}
            {fmtDateShort(goal.formula?.assessmentDate ?? "")}.
          </Alert>
        )}
        {planUsesOther && current && planGoal && (
          <p className="type-body-sm text-text-secondary">
            {planGoal.editedInPlan
              ? `O plano vigente usa uma meta própria (${fmtKcal(planGoal.kcal)}).`
              : `O plano vigente usa a meta de ${fmtDateShort(planGoalSource?.createdAt ?? planGoal.createdAt)} (${fmtKcal(planGoal.kcal)}).`}{" "}
            <Link href={`/planos/${current.id}`} className="font-medium text-primary hover:underline">
              Abrir plano
            </Link>
          </p>
        )}
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      {saved && goal && (
        <Alert
          tone="success"
          action={
            <Button variant="secondary" size="sm" onClick={() => setNewPlanOpen(true)}>
              Criar plano com esta meta
            </Button>
          }
        >
          Novos planos de {firstName} começam com esta meta.
        </Alert>
      )}
      {saved && outdatedDrafts.length > 0 && (
        <Alert
          tone="info"
          action={outdatedDrafts.slice(0, 3).map((d) => (
            <Link key={d.id} href={`/planos/${d.id}`} className={buttonClasses("secondary", "sm")}>
              {outdatedDrafts.length === 1 ? "Abrir rascunho" : `Abrir ${d.title}`}
            </Link>
          ))}
        >
          {outdatedDrafts.length === 1
            ? `1 rascunho ainda não usa esta meta: ${outdatedDrafts[0].title}.`
            : `${outdatedDrafts.length} rascunhos ainda não usam esta meta: ${outdatedDrafts.map((d) => d.title).join(", ")}.`}
        </Alert>
      )}
      {main}
      <GoalHistory patient={patient} plans={plans} />
      <NewPlanDialog open={newPlanOpen} onClose={() => setNewPlanOpen(false)} patientId={patient.id} />
    </div>
  );
}

function GoalHistory({ patient, plans: allPlans }: { patient: Patient; plans: PlanHeader[] }) {
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const previous = patient.goals.slice(0, -1).reverse();
  if (previous.length === 0) return null;
  const visible = showAll ? previous : previous.slice(0, HISTORY_PAGE);
  const plansOf = (g: PatientGoal) => allPlans.filter((p) => p.goal?.inheritedFromGoalId === g.id && !p.goal.editedInPlan);

  return (
    <Card padding="flush" aria-labelledby="metas-anteriores">
      <CardHeader inset id="metas-anteriores" title="Metas anteriores" />
      <div
        aria-hidden="true"
        className="hidden grid-cols-[120px_120px_minmax(0,160px)_minmax(0,1fr)_24px] gap-4 border-t border-border bg-surface-muted px-6 py-2 type-body-sm font-medium text-text-secondary sm:grid"
      >
        <span>Data</span>
        <span className="text-right">Energia</span>
        <span>P / C / G (g)</span>
        <span>Origem</span>
        <span />
      </div>
      <ul className="flex flex-col">
        {visible.map((g) => {
          const isOpen = expanded === g.id;
          const plans = plansOf(g);
          const macros = [g.proteinG, g.carbsG, g.fatG].map((v) => (v == null ? "—" : fmtNumber(Math.round(v)))).join(" / ");
          return (
            <li key={g.id} className="border-t border-border">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setExpanded(isOpen ? null : g.id)}
                className="flex w-full flex-col gap-2 px-4 py-4 text-left type-body-sm hover:bg-surface-muted sm:grid sm:grid-cols-[120px_120px_minmax(0,160px)_minmax(0,1fr)_24px] sm:items-center sm:gap-4 sm:px-6"
              >
                <span className="flex items-center justify-between gap-4 sm:contents">
                  <span className="font-medium tabular-nums">{fmtDateFull(g.createdAt)}</span>
                  <span className="tabular-nums sm:text-right">{fmtKcal(g.kcal)}</span>
                </span>
                <span className="tabular-nums text-text-secondary">
                  <span className="sm:hidden">P / C / G: </span>
                  {macros} g
                </span>
                <span className="break-words text-text-secondary">{goalOriginText(g)}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn("hidden size-4 justify-self-end text-text-tertiary transition-transform duration-200 sm:block", isOpen && "rotate-180")}
                />
              </button>
              {isOpen && (
                <div className="flex flex-col gap-2 bg-surface-muted px-4 py-4 type-body-sm sm:px-6">
                  {g.formula ? (
                    <p className="tabular-nums text-text-secondary">
                      Peso {fmtNumber(g.formula.weightKg, 1)} kg · Altura {fmtNumber(g.formula.heightM, 2)} m · {g.formula.ageYears} anos · TMB{" "}
                      {fmtKcal(g.formula.bmrKcal)} · GET {fmtKcal(g.formula.teeKcal)} (× {fmtFactor(g.formula.activityFactor)})
                    </p>
                  ) : (
                    <p className="text-text-secondary">Meta digitada, sem cálculo por fórmula.</p>
                  )}
                  <p className="flex flex-wrap items-center gap-x-2">
                    <span className="text-text-secondary">Planos que usam:</span>
                    {plans.length === 0 && <span>nenhum</span>}
                    {plans.map((p, i) => (
                      <span key={p.id}>
                        <Link href={`/planos/${p.id}`} className="font-medium text-primary hover:underline">
                          {p.title}
                        </Link>
                        {i < plans.length - 1 && ","}
                      </span>
                    ))}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {previous.length > HISTORY_PAGE && !showAll && (
        <div className="border-t border-border px-4 py-2 sm:px-6">
          <Button variant="ghost" onClick={() => setShowAll(true)}>
            Ver todas ({previous.length})
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Tira o `?editar=1` da URL sem navegar, para um recarregamento não reabrir o editor. */
function clearEditParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("editar")) return;
  url.searchParams.delete("editar");
  window.history.replaceState(null, "", url.pathname + url.search);
}
