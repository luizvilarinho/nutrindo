"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AdherenceDays } from "@/components/domain/adherence-days";
import { CheckInBadge } from "@/components/domain/checkin-badge";
import { NewPlanDialog } from "@/components/domain/new-plan-dialog";
import { Card, CardHeader } from "@/components/ui/card";
import { Button, buttonClasses } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdherence, useCheckIns } from "@/lib/api/follow-up";
import { usePatient } from "@/lib/api/patients";
import { cn } from "@/lib/cn";
import { fmtDateFull, fmtDateShort, fmtNumber, fmtPercent, fmtRelative } from "@/lib/format";
import { bmi, type Adherence, type Anamnesis, type Patient, type PatientOverview } from "@nutrindo/core";
import { goalOriginText } from "../_lib/energy";
import { currentGoal, dayStatusFrom, firstPublishedOf } from "../_lib/patient";
import { GoalMacroList } from "./goal-macros";
import { InviteDialog } from "./patient-dialogs";
import { TabSkeleton } from "./tab-skeleton";

const linkClass = "type-body-sm font-medium text-primary hover:underline";

const ANAMNESIS_SUMMARY: { key: keyof Omit<Anamnesis, "updatedAt">; label: string }[] = [
  { key: "objectives", label: "Objetivo" },
  { key: "routine", label: "Rotina" },
  { key: "physicalActivity", label: "Atividade" },
  { key: "preferences", label: "Preferências" },
  { key: "aversions", label: "Aversões" },
  { key: "restrictions", label: "Restrições" },
];

function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <p className="type-body-sm text-text-secondary">{children}</p>
      {action}
    </div>
  );
}

type StepAction = { label: string; href: string } | { label: string; onClick: () => void } | null;

type Step = { label: string; done: boolean; status: string; action: StepAction };

/** Botão do passo: o próximo passo pendente fica em destaque. */
function StepButton({ action, primary }: { action: NonNullable<StepAction>; primary: boolean }) {
  const variant = primary ? "primary" : "secondary";
  if ("href" in action) {
    return (
      <Link href={action.href} className={buttonClasses(variant, "sm")}>
        {action.label}
      </Link>
    );
  }
  return (
    <Button variant={variant} size="sm" onClick={action.onClick}>
      {action.label}
    </Button>
  );
}

/** Passos do cadastro ao plano publicado (Convite → Avaliação → Meta → Plano → Publicar). Some com plano publicado. */
function FirstSteps({ patient, overview }: { patient: Patient; overview: PatientOverview }) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const base = `/pacientes/${patient.id}`;
  const { drafts } = overview.plans;
  const goal = currentGoal(patient);
  const lastAssessment = [...patient.assessments].reverse().sort((x, y) => y.date.localeCompare(x.date))[0];
  const invite = patient.invite;

  const steps: Step[] = [
    {
      label: "Convite",
      done: invite?.status === "aceito",
      status:
        invite?.status === "aceito"
          ? "Acesso ativo"
          : invite?.status === "pendente"
            ? `Enviado em ${fmtDateShort(invite.sentAt)}, aguardando o aceite`
            : invite?.status === "expirado"
              ? "O convite expirou"
              : "Ainda não enviado",
      action: { label: invite?.status === "pendente" ? "Ver convite" : "Enviar convite", onClick: () => setInviteOpen(true) },
    },
    {
      label: "Avaliação",
      done: Boolean(lastAssessment),
      status: lastAssessment ? `Registrada em ${fmtDateFull(lastAssessment.date)}` : "Peso e altura, usados no cálculo da meta",
      action: { label: "Registrar avaliação", href: `${base}/avaliacoes` },
    },
    {
      label: "Meta",
      done: Boolean(goal),
      status: goal ? `${fmtNumber(goal.kcal)} kcal por dia` : "Calorias e macronutrientes do dia",
      action: { label: "Definir meta", href: `${base}/metas?editar=1` },
    },
    {
      label: "Plano",
      done: drafts.length > 0,
      status: drafts.length ? "Rascunho em edição" : "Em branco, de um modelo ou de outro plano",
      action: { label: "Criar plano", onClick: () => setNewPlanOpen(true) },
    },
    {
      label: "Publicar",
      done: false,
      status: drafts.length ? "Confira os totais e publique para o paciente ver" : "Depois de montar o plano",
      action: drafts.length ? { label: "Abrir rascunho", href: `/planos/${drafts[0].id}` } : null,
    },
  ];
  const next = steps.findIndex((s) => !s.done);

  return (
    <Card aria-labelledby="resumo-passos">
      <CardHeader id="resumo-passos" title="Primeiros passos" description="Do cadastro ao plano publicado" />
      <ol className="flex flex-col">
        {steps.map((s, i) => (
          <li key={s.label} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
            <span
              aria-hidden="true"
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-sm type-caption tabular-nums",
                s.done ? "text-success" : i === next ? "bg-primary-subtle text-green-800 ring-1 ring-primary" : "bg-neutral-100 text-text-tertiary",
              )}
            >
              {s.done ? <CircleCheck className="size-6" strokeWidth={1.5} /> : i + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className={cn("font-medium", s.done ? "text-text-secondary" : "text-text")}>
                {s.label}
                <span className="sr-only">{s.done ? " (feito)" : " (pendente)"}</span>
              </span>
              <span className="type-body-sm text-text-tertiary tabular-nums">{s.status}</span>
            </div>
            {!s.done && s.action && patient.active && (
              <div className="flex w-full pl-10 sm:w-auto sm:pl-0">
                <StepButton action={s.action} primary={i === next} />
              </div>
            )}
          </li>
        ))}
      </ol>
      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} patient={patient} />
      <NewPlanDialog open={newPlanOpen} onClose={() => setNewPlanOpen(false)} patientId={patient.id} />
    </Card>
  );
}

/** "12 de 20 refeições previstas desde 25/11" (o "desde" só quando o plano é mais novo que o período). */
function expectedLine(a: Adherence, days: number): string {
  const since = a.sinceFirstPlan ? ` desde ${fmtDateShort(a.since)}` : ` nos últimos ${days} dias`;
  return `${fmtNumber(a.checkIns)} de ${fmtNumber(a.expected)} ${a.expected === 1 ? "refeição prevista registrada" : "refeições previstas registradas"}${since}`;
}

export function SummaryTab({ patientId }: { patientId: string }) {
  const query = usePatient(patientId);
  const checkInsQuery = useCheckIns(patientId);
  const a30Query = useAdherence(patientId, 30);
  // Sem dados: carregando, ou o cabeçalho (mesma consulta) já mostra o erro ou o "não encontrado".
  if (!query.data) return query.isPending ? <TabSkeleton /> : null;

  const { patient, overview } = query.data;
  const base = `/pacientes/${patient.id}`;
  const goal = currentGoal(patient);
  const a7 = overview.adherence7;
  const a30 = a30Query.data;
  const { current } = overview.plans;
  const assessments = [...patient.assessments].reverse().sort((x, y) => y.date.localeCompare(x.date));
  const last = assessments[0];
  const anamnesis = patient.anamnesis;
  const allCheckIns = checkInsQuery.data ?? [];
  const checkIns = allCheckIns.slice(0, 5);
  const statusOf = dayStatusFrom(allCheckIns, firstPublishedOf(overview.plans), overview.currentDays);
  const followUpError = checkInsQuery.isError || a30Query.isError;
  const retryFollowUp = () => {
    void checkInsQuery.refetch();
    void a30Query.refetch();
  };

  const goalCard = (
    <Card aria-labelledby="resumo-meta">
      <CardHeader
        id="resumo-meta"
        title="Meta diária"
        action={goal && <Link href={`${base}/metas`} className={linkClass}>Editar</Link>}
      />
      {goal ? (
        <>
          <p className="flex items-baseline gap-2">
            <span className="type-stat tabular-nums">{fmtNumber(goal.kcal)}</span>
            <span className="text-text-secondary">kcal</span>
          </p>
          <GoalMacroList goal={goal} />
          <p className="border-t border-border pt-4 type-caption text-text-tertiary">{goalOriginText(goal)}</p>
        </>
      ) : (
        <Empty action={<Link href={`${base}/metas?editar=1`} className={buttonClasses("secondary", "sm")}>Definir meta</Link>}>
          Meta ainda não definida.
        </Empty>
      )}
    </Card>
  );

  const adherenceCard = (
    <Card aria-labelledby="resumo-adesao">
      <CardHeader id="resumo-adesao" title="Adesão · 7 dias" action={<Link href={`${base}/adesao`} className={linkClass}>Detalhes</Link>} />
      <div className="flex gap-8">
        <p className="flex flex-col">
          <span className="type-stat tabular-nums">{fmtPercent(a7.coverage)}</span>
          <span className="type-caption text-text-tertiary">registro</span>
        </p>
        <p className="flex flex-col" title="Em parte conta como meia">
          <span className="type-stat tabular-nums">{fmtPercent(a7.followedPct)}</span>
          <span className="type-caption text-text-tertiary">seguidas</span>
        </p>
      </div>
      {followUpError ? (
        <ErrorState compact onRetry={retryFollowUp} />
      ) : !a30 || checkInsQuery.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <>
          {current && (
            <p className="type-caption text-text-tertiary tabular-nums">
              {expectedLine(a7, 7)}. Em parte conta como meia. Em 30 dias: registro {fmtPercent(a30.coverage)} · seguidas{" "}
              {fmtPercent(a30.followedPct)}.
            </p>
          )}
          <AdherenceDays statusOf={statusOf} weeks={2} showLegend />
          {a30.checkIns === 0 && (
            <p className="type-body-sm text-text-secondary">
              {current ? "Nenhum check-in nos últimos 30 dias." : "Publique um plano para o paciente começar a registrar."}
            </p>
          )}
        </>
      )}
    </Card>
  );

  const assessmentCard = (
    <Card aria-labelledby="resumo-avaliacao">
      <CardHeader
        id="resumo-avaliacao"
        title="Última avaliação"
        action={<Link href={`${base}/avaliacoes`} className={buttonClasses("ghost", "sm")}>Nova</Link>}
      />
      {last ? (
        <>
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 type-body-sm">
            <dt className="text-text-tertiary">Data</dt>
            <dd className="tabular-nums">{fmtDateFull(last.date)}</dd>
            <dt className="text-text-tertiary">Peso</dt>
            <dd className="font-medium tabular-nums">{fmtNumber(last.weightKg, 1)} kg</dd>
            <dt className="text-text-tertiary">Altura</dt>
            <dd className="tabular-nums">{fmtNumber(last.heightM, 2)} m</dd>
            <dt className="text-text-tertiary">IMC</dt>
            <dd className="tabular-nums">{fmtNumber(bmi(last.weightKg, last.heightM), 1)}</dd>
          </dl>
          {assessments.length > 1 && (
            <ul className="flex flex-col gap-2 border-t border-border pt-4 type-body-sm">
              {assessments.slice(1, 4).map((a) => (
                <li key={a.id} className="flex justify-between gap-4">
                  <span className="tabular-nums text-text-tertiary">{fmtDateFull(a.date)}</span>
                  <span className="tabular-nums">{fmtNumber(a.weightKg, 1)} kg</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <Empty>Nenhuma avaliação registrada.</Empty>
      )}
    </Card>
  );

  const anamnesisCard = (
    <Card aria-labelledby="resumo-anamnese">
      <CardHeader
        id="resumo-anamnese"
        title="Anamnese"
        action={anamnesis && <Link href={`${base}/anamnese`} className={linkClass}>Abrir</Link>}
      />
      {anamnesis ? (
        <>
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 type-body-sm">
            {ANAMNESIS_SUMMARY.map((f) => (
              <div key={f.key} className="contents">
                <dt className="text-text-tertiary">{f.label}</dt>
                <dd className="break-words">{anamnesis[f.key] || "—"}</dd>
              </div>
            ))}
          </dl>
          {anamnesis.professionalNotes && (
            <p className="rounded-sm bg-surface-muted px-4 py-2 type-body-sm break-words text-text-secondary">{anamnesis.professionalNotes}</p>
          )}
        </>
      ) : (
        <Empty action={<Link href={`${base}/anamnese`} className={buttonClasses("secondary", "sm")}>Preencher anamnese</Link>}>
          Anamnese ainda não preenchida.
        </Empty>
      )}
    </Card>
  );

  const checkInsCard = (
    <Card padding="flush" aria-labelledby="resumo-checkins">
      <CardHeader
        inset
        id="resumo-checkins"
        title="Check-ins recentes"
        action={checkIns.length > 0 && <Link href={`${base}/adesao`} className={linkClass}>Ver todos</Link>}
      />
      {checkInsQuery.isError ? (
        <div className="border-t border-border px-4 py-4 sm:px-6">
          <ErrorState compact onRetry={() => checkInsQuery.refetch()} />
        </div>
      ) : checkInsQuery.isPending ? (
        <div className="flex flex-col gap-2 border-t border-border px-4 py-4 sm:px-6" aria-busy="true">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : checkIns.length > 0 ? (
        <ul className="flex flex-col">
          {checkIns.map((c) => (
            <li key={c.id} className="flex items-start gap-4 border-t border-border px-4 py-4 sm:px-6">
              <CheckInBadge status={c.status} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-col">
                  <span className="font-medium">{c.mealName}</span>
                  <span className="type-body-sm tabular-nums text-text-tertiary">{fmtRelative(c.at)}</span>
                </div>
                {c.note && <p className="rounded-sm bg-surface-muted px-4 py-2 type-body-sm break-words text-text-secondary">{c.note}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-4 py-6 type-body-sm text-text-secondary sm:px-6">
          {current ? "Nenhum check-in ainda." : "Publique um plano para o paciente começar a registrar."}
        </p>
      )}
    </Card>
  );

  // Com plano publicado, o acompanhamento (Adesão e Check-ins) vem antes de Meta e Avaliação.
  if (current) {
    return (
      <div className="flex flex-col gap-4 lg:gap-6">
        <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
          {adherenceCard}
          {checkInsCard}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {goalCard}
          {assessmentCard}
          {anamnesisCard}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <FirstSteps patient={patient} overview={overview} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {goalCard}
        {adherenceCard}
        {assessmentCard}
      </div>
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        {anamnesisCard}
        {checkInsCard}
      </div>
    </div>
  );
}
