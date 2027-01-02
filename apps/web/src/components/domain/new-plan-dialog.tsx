"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { isPartial, kcalRange, matchesText, mealFoodIds, type PlanListItem, type PlanSource, resolveDays } from "@nutrindo/core";
import { useFoodsMap } from "@/lib/api/foods";
import { usePatient, usePatientList } from "@/lib/api/patients";
import { useCreatePlan, usePlan, usePlanList } from "@/lib/api/plans";
import { useTemplates } from "@/lib/api/templates";
import { firstName as firstNameOf, fmtDateShort, fmtNumber, planKcalText } from "@/lib/format";
import { Alert } from "../ui/alert";
import { Avatar, avatarTone } from "../ui/avatar";
import { Button, buttonClasses } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, Input, RadioGroup } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { useToast } from "../ui/toast";
import { DietTabs } from "@/components/domain/diet-tabs";
import { BuiltInBadge } from "@/components/domain/built-in-badge";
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

/** Lista carregando ou com falha, dentro do diálogo. */
function ListState({ error, onRetry }: { error: boolean; onRetry: () => void }) {
  if (error) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 type-body-sm text-text-secondary">
        Não foi possível carregar.
        <Button variant="ghost" size="sm" onClick={onRetry}>
          Tentar de novo
        </Button>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <Skeleton className="h-12 rounded-sm" />
      <Skeleton className="h-12 rounded-sm" />
      <Skeleton className="h-12 rounded-sm" />
    </div>
  );
}

function signed(n: number, unit: string): string {
  const r = Math.round(n);
  if (r === 0) return `0 ${unit}`;
  return `${r > 0 ? "+" : "−"}${fmtNumber(Math.abs(r))} ${unit}`;
}

const NO_IDS: string[] = [];

function NewPlanFlow({ onClose, patientId: fixedPatient, templateId: fixedTemplate }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [patientId, setPatientId] = useState<string | null>(fixedPatient ?? null);
  const [step, setStep] = useState<Step>(fixedPatient ? (fixedTemplate ? "conferir" : "origem") : "paciente");
  const [origin, setOrigin] = useState<Origin>(fixedTemplate ? "modelo" : "zero");
  const [templateId, setTemplateId] = useState<string | null>(fixedTemplate ?? null);
  const [sourcePatientId, setSourcePatientId] = useState<string | null>(null);
  const [sourcePlanId, setSourcePlanId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // Cada consulta só roda no passo que precisa dela.
  const activePatients = usePatientList({ situation: "ativos", sort: "nome" }, step === "paciente");
  const patientQuery = usePatient(step === "paciente" ? null : patientId);
  const patientPlans = usePlanList(step === "origem" ? patientId : null);
  // Com o modelo fixo, já carrega para mostrar o nome dele no título enquanto escolhe o paciente.
  const needsTemplates = origin === "modelo" && (step !== "paciente" || Boolean(fixedTemplate));
  const templates = useTemplates("plano", needsTemplates);
  const allPatients = usePatientList({ situation: "todos", sort: "nome" }, origin === "plano" && step !== "paciente");
  const sourcePlans = usePlanList(origin === "plano" && step === "origem" ? sourcePatientId : null);
  const sourcePlanQuery = usePlan(origin === "plano" && step === "conferir" ? sourcePlanId : null);
  const createPlan = useCreatePlan();

  const template = templateId ? (templates.data?.find((t) => t.id === templateId) ?? null) : null;
  const sourcePlan = sourcePlanQuery.data?.plan ?? null;
  const [reviewDay, setReviewDay] = useState<string | null>(null);
  const review = (step !== "conferir" ? null : origin === "modelo" ? template : sourcePlan) ?? { meals: [], generalNotes: "" };
  const templateIds = useMemo(
    () => (needsTemplates && step === "origem" ? (templates.data ?? []).flatMap((t) => mealFoodIds(t.meals)) : NO_IDS),
    [needsTemplates, step, templates.data],
  );
  const foods = useFoodsMap(step === "conferir" ? mealFoodIds(review.meals) : templateIds);

  const patient = patientQuery.data?.patient ?? null;
  const drafts = patientPlans.data?.drafts ?? [];
  const sourcePatient = sourcePatientId ? (allPatients.data?.rows.find((p) => p.id === sourcePatientId) ?? null) : null;

  function create() {
    if (!patientId || createPlan.isPending) return;
    const source: PlanSource =
      origin === "modelo" && templateId
        ? { kind: "modelo", templateId }
        : origin === "plano" && sourcePlanId
          ? { kind: "plano", planId: sourcePlanId }
          : { kind: "zero" };
    createPlan.mutate(
      { patientId, source },
      {
        onSuccess: ({ id }) => {
          onClose();
          router.push(`/planos/${id}`);
        },
        onError: () => toast("Não foi possível criar o plano. Tente de novo.", "info"),
      },
    );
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

  const reviewLoading = step === "conferir" && (patientQuery.isPending || foods.isPending || (origin === "modelo" ? templates.isPending : sourcePlanQuery.isPending));
  const canContinue =
    step === "paciente"
      ? Boolean(patientId)
      : step === "origem"
        ? Boolean(patient) && (origin === "zero" || (origin === "modelo" && Boolean(templateId)) || (origin === "plano" && Boolean(sourcePlanId)))
        : !reviewLoading && Boolean(patient) && (origin === "modelo" ? Boolean(template) : Boolean(sourcePlan));
  const canGoBack = (step === "origem" && !fixedPatient) || (step === "conferir" && !(fixedPatient && fixedTemplate));
  const isLast = step === "conferir" || (step === "origem" && origin === "zero");

  // ---------- passos ----------

  let body: ReactNode = null;

  if (step === "paciente") {
    const list = (activePatients.data?.rows ?? []).filter((p) => matchesText(p.name, query));
    body = (
      <>
        <Field label="Paciente">
          <Input type="search" placeholder="Buscar pelo nome" value={query} onChange={(e) => setQuery(e.target.value)} />
        </Field>
        <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
          {!activePatients.isSuccess ? (
            <ListState error={activePatients.isError} onRetry={() => activePatients.refetch()} />
          ) : (
            list.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum paciente ativo encontrado.</p>
          )}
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

  if (step !== "paciente" && !patient) {
    body = <ListState error={patientQuery.isError} onRetry={() => patientQuery.refetch()} />;
  }

  if (step === "origem" && patient) {
    const planTemplates = (templates.data ?? []).filter((t) => matchesText(`${t.name} ${t.description}`, origin === "modelo" ? query : ""));
    const withPlans = (allPatients.data?.rows ?? []).filter(
      (p) => p.id !== patient.id && (p.currentPlan !== null || p.hasDraft) && matchesText(p.name, origin === "plano" ? query : ""),
    );
    const plansOfSource: PlanListItem[] = sourcePlans.data
      ? [...(sourcePlans.data.current ? [sourcePlans.data.current] : []), ...sourcePlans.data.drafts, ...sourcePlans.data.history]
      : [];
    body = (
      <>
        <p className="type-body-sm text-text-secondary">
          Plano para <span className="font-medium text-text">{patient.name}</span>
        </p>
        {patientPlans.data?.current && (
          <Alert tone="info">{firstNameOf(patient.name)} já tem um plano publicado. Para mudar esse plano, use &quot;Editar plano&quot;, na aba Planos.</Alert>
        )}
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
        {origin === "zero" && patient.goals.length === 0 && (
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
              {!templates.isSuccess || foods.isPending ? (
                <ListState error={templates.isError || foods.isError} onRetry={() => (templates.isError ? templates.refetch() : foods.refetch())} />
              ) : (
                <>
                  {planTemplates.length === 0 && (
                    <p className="type-body-sm text-text-secondary">Nenhum modelo de plano. Crie no construtor, em Salvar como modelo.</p>
                  )}
                  {planTemplates.map((t) => {
                    const days = resolveDays(foods.map, t);
                    return (
                      <Choice key={t.id} selected={t.id === templateId} onSelect={() => setTemplateId(t.id)}>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate font-medium" title={t.name}>
                              {t.name}
                            </span>
                            {t.builtIn && <BuiltInBadge />}
                          </span>
                          {t.description && <span className="truncate type-body-sm text-text-tertiary">{t.description}</span>}
                        </span>
                        <span className="shrink-0 type-body-sm tabular-nums text-text-secondary">
                          {t.meals.length} refeições · {planKcalText({ ...kcalRange(days), dayCount: days.length })}
                        </span>
                      </Choice>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        )}
        {origin === "plano" && !sourcePatient && (
          <div className="flex flex-col gap-4">
            <Field label="Paciente de origem">
              <Input type="search" placeholder="Buscar pelo nome" value={query} onChange={(e) => setQuery(e.target.value)} />
            </Field>
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {!allPatients.isSuccess ? (
                <ListState error={allPatients.isError} onRetry={() => allPatients.refetch()} />
              ) : (
                withPlans.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum outro paciente com plano.</p>
              )}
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
              {!sourcePlans.isSuccess && <ListState error={sourcePlans.isError} onRetry={() => sourcePlans.refetch()} />}
              {plansOfSource.map((pl) => (
                <Choice key={pl.id} selected={pl.id === sourcePlanId} onSelect={() => setSourcePlanId(pl.id)}>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium" title={pl.title}>
                      {pl.title}
                    </span>
                    <span className="type-body-sm tabular-nums text-text-tertiary">
                      {pl.publishedAt ? `Publicado em ${fmtDateShort(pl.publishedAt)}` : `Editado em ${fmtDateShort(pl.updatedAt)}`} ·{" "}
                      {planKcalText(pl)}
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

  if (step === "conferir" && patient && reviewLoading) {
    body = <ListState error={false} onRetry={() => undefined} />;
  } else if (step === "conferir" && patient && (origin === "modelo" ? templates.isError || !template : sourcePlanQuery.isError || !sourcePlan)) {
    body = <ListState error onRetry={() => (origin === "modelo" ? templates.refetch() : sourcePlanQuery.refetch())} />;
  } else if (step === "conferir" && patient) {
    const { meals } = review;
    const days = resolveDays(foods.map, review);
    const day = days.find((d) => d.id === reviewDay) ?? days[0];
    const sourceName = origin === "modelo" ? `Modelo: ${template?.name ?? ""}` : `Plano de origem: ${sourcePlan?.title ?? ""}`;
    const totals = day.plan.totals;
    const goal = patient.goals.at(-1) ?? null;
    const firstName = firstNameOf(patient.name);
    const rows: { key: "kcal" | "proteinG" | "carbsG" | "fatG"; value: number; goal: number | null; unit: string }[] = [
      { key: "kcal", value: totals.totals.kcal, goal: goal?.kcal ?? null, unit: "kcal" },
      { key: "proteinG", value: totals.totals.proteinG, goal: goal?.proteinG ?? null, unit: "g" },
      { key: "carbsG", value: totals.totals.carbsG, goal: goal?.carbsG ?? null, unit: "g" },
      { key: "fatG", value: totals.totals.fatG, goal: goal?.fatG ?? null, unit: "g" },
    ];
    const hasGuidance = meals.some((m) => m.notes) || Boolean(review.generalNotes);
    const restrictions = patient.anamnesis?.restrictions;
    body = (
      <>
        <p className="type-body-sm text-text-secondary">
          {sourceName} → <span className="font-medium text-text">{patient.name}</span>
        </p>
        {day.id && <DietTabs days={days} value={day.id} onChange={setReviewDay} />}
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
          São copiados {day.id && "dietas, dias da semana, "}refeições, alimentos, quantidades, substituições, opções e orientações, sem ajuste automático.{" "}
          {goal ? `A meta é a de ${firstName}.` : `${firstName} ainda não tem meta definida.`} O plano entra como rascunho e{" "}
          {firstName} não vê nada até você publicar.
          {origin === "plano" && sourcePlan?.supplements && sourcePatient?.id !== patient.id && " A suplementação não é copiada para outro paciente."}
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
      title={fixedTemplate && template ? `Novo plano com o modelo "${template.name}"` : "Novo plano"}
      size="lg"
      footer={
        <>
          {canGoBack && (
            <Button variant="secondary" onClick={back}>
              Voltar
            </Button>
          )}
          <Button variant="primary" onClick={next} disabled={!canContinue || createPlan.isPending}>
            {isLast ? (createPlan.isPending ? "Criando…" : "Criar rascunho") : "Continuar"}
          </Button>
        </>
      }
    >
      {body}
    </Dialog>
  );
}

function planBadge(plan: Pick<PlanListItem, "status" | "firstOpenedAt">) {
  if (plan.status === "publicado") return plan.firstOpenedAt ? "publicado" : "nao-lido";
  return plan.status;
}
