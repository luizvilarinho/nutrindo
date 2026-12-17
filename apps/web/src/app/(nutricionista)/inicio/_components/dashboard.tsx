"use client";

import { ChevronRight, Eye, LayoutTemplate, MessageCircle, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { attentionDetail, attentionMessage } from "@/components/domain/attention";
import { CheckInBadge } from "@/components/domain/checkin-badge";
import { NewPlanDialog } from "@/components/domain/new-plan-dialog";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Avatar, avatarTone } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useDashboard } from "@/lib/api/follow-up";
import { useViewer } from "@/lib/api/viewer";
import { cn } from "@/lib/cn";
import { daysSince, firstName, fmtDateLong, fmtDateShort, fmtNumber, fmtPercent, fmtTime, greeting, plural } from "@/lib/format";
import { whatsappUrl } from "@/lib/whatsapp";
import type { Dashboard as DashboardData } from "@nutrindo/core";

const ATTENTION_LIMIT = 5;
const DRAFTS_LIMIT = 5;
const ACTIVITY_LIMIT = 6;

function editedLabel(iso: string): string {
  const days = daysSince(iso);
  if (days <= 0) return "editado hoje";
  if (days === 1) return "editado ontem";
  return `editado em ${fmtDateShort(iso)}`;
}

type StatCardProps = { label: string; value: string; caption: string; href: string; warn?: boolean; title?: string };

/** Indicador do Início; leva à lista de pacientes com o filtro correspondente. */
function StatCard({ label, value, caption, href, warn = false, title }: StatCardProps) {
  return (
    <Link
      href={href}
      title={title}
      className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-4 transition-colors duration-150 ease-out hover:border-border-strong hover:bg-surface-muted sm:p-6"
    >
      <span className="type-body-sm text-text-secondary">{label}</span>
      <span className="type-stat text-text">{value}</span>
      <span className={cn("type-caption", warn ? "text-warning-text" : "text-text-tertiary")}>{caption}</span>
    </Link>
  );
}

function Stats({ data }: { data: DashboardData }) {
  // Calculado na API, somando os pacientes ativos (adesão de 7 dias).
  const { active: activeCount, newThisMonth, followedPct: avg, coverage, drafts: draftCount, firstPlanDrafts: firstPlans, withoutCheckIn } = data.stats;
  const days = data.stats.inactivityDays;

  return (
    <section aria-label="Resumo" className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
      <StatCard
        href="/pacientes"
        label="Pacientes ativos"
        value={fmtNumber(activeCount)}
        caption={newThisMonth === 0 ? "nenhum novo este mês" : plural(newThisMonth, "novo este mês", "novos este mês")}
      />
      <StatCard
        href="/pacientes?ordem=adesao"
        label="Adesão · 7 dias"
        value={fmtPercent(avg)}
        caption={
          avg === null
            ? "sem check-ins nos últimos 7 dias"
            : `seguidas entre as registradas · ${fmtPercent(coverage)} das previstas foram registradas`
        }
        title="Seguidas: segui e em parte (conta como meia) entre as refeições registradas. Registro: refeições registradas entre as previstas desde a publicação do plano."
      />
      <StatCard
        href="/pacientes?plano=rascunho"
        label="Planos em rascunho"
        value={fmtNumber(draftCount)}
        caption={firstPlans === 0 ? "em edição" : plural(firstPlans, "para paciente ainda sem plano", "para pacientes ainda sem plano")}
      />
      <StatCard
        href="/pacientes?foco=sem-checkin"
        label={`Sem check-in há ${days}+ dias`}
        value={fmtNumber(withoutCheckIn)}
        caption={withoutCheckIn === 0 ? "todos em dia" : "para contatar"}
        warn={withoutCheckIn > 0}
      />
    </section>
  );
}

function Attention({ data, nutritionistName }: { data: DashboardData; nutritionistName: string }) {
  const entries = data.attention;
  const shown = entries.slice(0, ATTENTION_LIMIT);
  return (
    <Card padding="flush" aria-labelledby="atencao">
      <CardHeader
        inset
        id="atencao"
        title={entries.length ? `Quem precisa de atenção · ${fmtNumber(entries.length)}` : "Quem precisa de atenção"}
        description="Baseado nos check-ins, na leitura do plano e nos convites"
        action={
          <Link href="/pacientes?foco=atencao" className="type-body-sm font-medium text-primary hover:underline">
            Ver todos
          </Link>
        }
      />
      {shown.length === 0 ? (
        <div className="border-t border-border px-4 sm:px-6">
          <EmptyState compact title="Ninguém precisa de atenção agora" description="Quando alguém ficar sem check-in ou não abrir o plano, aparece aqui." />
        </div>
      ) : (
        <ul className="border-t border-border">
          {shown.map((entry) => {
            const { line, badge } = attentionDetail(entry, entry.adherence7);
            return (
              <li key={entry.patient.id} className="flex items-center gap-2 border-b border-border pr-4 last:border-b-0 sm:pr-6">
                <Link
                  href={`/pacientes/${entry.patient.id}`}
                  className="flex min-h-18 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 py-4 pl-4 transition-colors duration-150 ease-out hover:bg-surface-muted sm:flex-nowrap sm:pl-6"
                >
                  <Avatar name={entry.patient.name} tone={avatarTone(entry.patient.id)} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium" title={entry.patient.name}>
                      {entry.patient.name}
                    </span>
                    <span className="truncate type-body-sm text-text-tertiary tabular-nums">{line}</span>
                  </span>
                  <span className="flex w-full pl-14 sm:w-auto sm:pl-0">{badge}</span>
                  <ChevronRight aria-hidden="true" className="hidden size-6 shrink-0 text-text-tertiary sm:block" strokeWidth={1.5} />
                </Link>
                <a
                  href={whatsappUrl(entry.patient.phone, attentionMessage(entry, nutritionistName))}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Mandar mensagem para ${entry.patient.name} no WhatsApp`}
                  title="Mensagem pronta no WhatsApp"
                  className={buttonClasses("icon")}
                >
                  <MessageCircle aria-hidden="true" className="size-6" strokeWidth={1.5} />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Drafts({ data }: { data: DashboardData }) {
  const drafts = data.drafts;
  return (
    <Card aria-labelledby="rascunhos">
      <CardHeader id="rascunhos" title="Rascunhos" action={drafts.length > 0 && <Badge tone="neutral">{fmtNumber(drafts.length)}</Badge>} />
      {drafts.length === 0 ? (
        <p className="type-body-sm text-text-tertiary">Nenhum rascunho</p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {drafts.slice(0, DRAFTS_LIMIT).map((plan) => {
            const name = plan.patientName;
            return (
              <li key={plan.id}>
                <Link
                  href={`/planos/${plan.id}`}
                  className="flex min-h-12 items-center gap-4 rounded-sm px-2 py-2 transition-colors duration-150 ease-out hover:bg-surface-muted"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium" title={name}>
                      {name}
                    </span>
                    <span className="truncate type-body-sm text-text-tertiary tabular-nums" title={plan.title}>
                      {plan.title} · {editedLabel(plan.updatedAt)}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-text-tertiary" strokeWidth={1.5} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {drafts.length > DRAFTS_LIMIT && (
        <p className="type-caption text-text-tertiary">
          Mostrando {DRAFTS_LIMIT} de {fmtNumber(drafts.length)}. Os demais estão na aba Planos de cada paciente.
        </p>
      )}
    </Card>
  );
}

function Activity({ data }: { data: DashboardData }) {
  const entries = data.today;
  const hidden = entries.length - ACTIVITY_LIMIT;
  return (
    <Card aria-labelledby="atividade">
      <CardHeader id="atividade" title="Atividade de hoje" />
      {entries.length === 0 ? (
        <p className="type-body-sm text-text-tertiary">Nenhuma atividade hoje ainda</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {entries.slice(0, ACTIVITY_LIMIT).map((e) => (
            <li key={e.kind === "checkin" ? e.checkIn.id : `leitura-${e.plan.id}`} className="flex items-center gap-4">
              {e.kind === "checkin" ? (
                <CheckInBadge status={e.checkIn.status} />
              ) : (
                <Badge tone="info" icon={Eye}>
                  Leu
                </Badge>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate type-body-sm" title={e.patient.name}>
                  {e.kind === "checkin" ? `${e.patient.name} · ${e.checkIn.mealName.toLowerCase()}` : `${e.patient.name} abriu o plano`}
                </span>
                {e.kind === "checkin" && e.checkIn.note.trim() && (
                  <span className="truncate type-caption text-text-secondary" title={e.checkIn.note}>
                    “{e.checkIn.note.trim()}”
                  </span>
                )}
              </span>
              <span className="type-caption text-text-tertiary tabular-nums">{fmtTime(e.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && <p className="type-caption text-text-tertiary">{plural(hidden, "outro registro hoje", "outros registros hoje")}</p>}
    </Card>
  );
}

/** Início do nutricionista: indicadores, quem precisa de atenção, rascunhos e atividade de hoje. */
export function Dashboard() {
  const query = useDashboard();
  const nutritionistName = useViewer().data?.nutritionist?.name ?? "";
  const [newPlanOpen, setNewPlanOpen] = useState(false);

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) {
    return (
      <PageContainer>
        <ErrorState onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }

  const data = query.data;
  const nutriFirst = firstName(nutritionistName);
  const { hasPatients, hasActive } = data;

  return (
    <PageContainer>
      <PageHeader
        eyebrow={fmtDateLong()}
        title={`${greeting()}, ${nutriFirst}`}
        actions={
          <>
            {hasActive && (
              <Button variant="secondary" onClick={() => setNewPlanOpen(true)}>
                <LayoutTemplate aria-hidden="true" className="size-4" />
                Novo plano
              </Button>
            )}
            <Link href="/pacientes/novo" className={buttonClasses("primary")}>
              <Plus aria-hidden="true" className="size-4" />
              Novo paciente
            </Link>
          </>
        }
      />

      {hasPatients ? (
        <>
          <Stats data={data} />
          <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Attention data={data} nutritionistName={nutritionistName} />
            <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
              <Drafts data={data} />
              <Activity data={data} />
            </div>
          </div>
        </>
      ) : (
        <Card>
          <EmptyState
            title="Vamos começar"
            description="Cadastre seu primeiro paciente ou traga a sua lista de uma planilha. Depois, é só montar o plano."
            actions={
              <>
                <Link href="/pacientes/novo" className={buttonClasses("primary")}>
                  <Plus aria-hidden="true" className="size-4" />
                  Cadastrar paciente
                </Link>
                <Link href="/pacientes/importar" className={buttonClasses("secondary")}>
                  <Upload aria-hidden="true" className="size-4" />
                  Importar planilha
                </Link>
              </>
            }
          />
        </Card>
      )}

      <NewPlanDialog open={newPlanOpen} onClose={() => setNewPlanOpen(false)} />
    </PageContainer>
  );
}
