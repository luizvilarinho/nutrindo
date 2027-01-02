"use client";

import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { MonthSwitcher } from "@/components/domain/month-switcher";
import { StatCard } from "@/components/domain/stat-card";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { MONTH_NAV } from "@/components/shell/nav-config";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useMonthOverview } from "@/lib/api/follow-up";
import { cn } from "@/lib/cn";
import { fmtDateShort, fmtMonthYear, fmtNumber, plural, toISODate } from "@/lib/format";
import { fmtCents, pastMonthSchema, PAYMENT_METHOD_LABELS, type MonthOverview, type MonthPayment, type MonthSummary } from "@nutrindo/core";
import { MonthDownload } from "./month-download";

const PAGE_SIZE = 50;

/** Mesmo cálculo do total: a lista precisa incluir os inativos. */
const DUE_LIST_HREF = "/pacientes?foco=a-receber&situacao=todos";

// A 1280px, os rótulos cabem em uma linha: senão, os números ficam desalinhados.
const STATS_GRID = "grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 xl:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]";
const RECEIVED_CELL = "col-span-2 sm:col-span-3 xl:col-span-1";
const NEW_PATIENTS_CELL = "col-span-2 sm:col-span-1";

// Celular e tablet: paciente e valor em cima, dia e forma embaixo; a partir de 1024px, uma linha só.
const ROW_GRID = cn(
  "grid grid-cols-[auto_minmax(0,1fr)_auto_24px] items-center gap-x-4 [grid-template-areas:'who_who_value_chev'_'date_method_method_chev']",
  "lg:grid-cols-[96px_minmax(0,1fr)_176px_128px_24px] lg:[grid-template-areas:'date_who_method_value_chev']",
);

function Stats({ summary }: { summary: MonthSummary }) {
  const { paidCents, refundedCents, sessionsDone, sessionsMissed, patientsSeen } = summary;
  // Sem nenhum lançamento, pode ser só falta de registro: não afirma que ninguém foi atendido.
  const none = sessionsMissed > 0 ? "Nenhuma consulta realizada" : "Nenhuma consulta registrada";
  const seen = sessionsDone > 0 ? plural(patientsSeen, "paciente atendido", "pacientes atendidos") : none;
  return (
    <section aria-label="Números do mês" className={STATS_GRID}>
      <StatCard
        className={RECEIVED_CELL}
        label="Recebido"
        value={fmtCents(summary.receivedCents)}
        caption={
          <>
            <span className="block">Conta pelo dia do pagamento, não da consulta.</span>
            {refundedCents > 0 && (
              <span className="block tabular-nums">
                <span className="whitespace-nowrap">{fmtCents(paidCents)}</span> em pagamentos e{" "}
                <span className="whitespace-nowrap">{fmtCents(refundedCents)}</span> em devoluções
              </span>
            )}
          </>
        }
      />
      <StatCard
        label="Consultas"
        value={fmtNumber(sessionsDone)}
        caption={
          <>
            <span className="block">{seen}</span>
            {sessionsMissed > 0 && <span className="block">{plural(sessionsMissed, "falta", "faltas")}</span>}
          </>
        }
      />
      <StatCard label="Planos publicados" value={fmtNumber(summary.plansPublished)} caption="No máximo um por paciente" />
      <StatCard className={NEW_PATIENTS_CELL} label="Pacientes novos" value={fmtNumber(summary.newPatients)} caption="Pela data de cadastro" />
    </section>
  );
}

/** Foto de hoje, fora da troca de mês: o que está em aberto pode ser de qualquer mês. */
function DueToday({ due }: { due: NonNullable<MonthOverview["dueToday"]> }) {
  return (
    <Card aria-labelledby="falta-receber" className="sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        <h2 id="falta-receber" className="type-h4">
          Falta receber
        </h2>
        <span className="type-stat text-text">{fmtCents(due.cents)}</span>
        <p className="type-body-sm text-text-secondary">
          {due.patients > 0
            ? `${plural(due.patients, "paciente", "pacientes")} com valor em aberto hoje, de qualquer mês.`
            : "Nenhum valor em aberto hoje."}
        </p>
      </div>
      {due.patients > 0 && (
        <Link href={DUE_LIST_HREF} className={buttonClasses("secondary")}>
          Ver pacientes
        </Link>
      )}
    </Card>
  );
}

function PaymentRow({ payment }: { payment: MonthPayment }) {
  const refund = payment.kind === "devolucao";
  return (
    <li className="border-t border-border">
      <Link
        href={`/pacientes/${payment.patientId}/consultas`}
        className={cn(ROW_GRID, "min-h-16 px-4 py-2 type-body-sm transition-colors duration-150 ease-out hover:bg-surface-muted sm:px-6")}
      >
        <span className="tabular-nums text-text-secondary [grid-area:date]">{fmtDateShort(payment.date)}</span>
        <span className="truncate font-medium text-text [grid-area:who]" title={payment.patientName}>
          {payment.patientName}
        </span>
        <span className="truncate text-text-secondary [grid-area:method]">
          {refund && "Devolução · "}
          {PAYMENT_METHOD_LABELS[payment.method]}
        </span>
        <span className="text-right font-medium whitespace-nowrap text-text tabular-nums [grid-area:value]">
          {fmtCents(refund ? -payment.amountCents : payment.amountCents)}
        </span>
        <ChevronRight aria-hidden="true" className="size-6 text-text-tertiary [grid-area:chev]" strokeWidth={1.5} />
      </Link>
    </li>
  );
}

/** Pagamentos e devoluções do mês, do mais recente para o mais antigo. */
function Payments({ month, payments }: { month: string; payments: MonthPayment[] }) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  const rows = payments.slice(0, visible);
  const hidden = payments.length - rows.length;
  return (
    <Card padding="flush" aria-labelledby="recebimentos">
      <CardHeader inset id="recebimentos" title="Recebimentos do mês" />
      {payments.length === 0 ? (
        <div className="flex flex-col border-t border-border p-4 type-body-sm sm:p-6">
          <p className="text-text">Nenhum recebimento em {fmtMonthYear(`${month}-01`)}.</p>
          <p className="text-text-secondary">Pagamentos e consultas são registrados na aba Consultas de cada paciente.</p>
        </div>
      ) : (
        <ul>
          {rows.map((p) => (
            <PaymentRow key={p.id} payment={p} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <div className="flex justify-center border-t border-border p-4">
          <Button onClick={() => setVisible((v) => v + PAGE_SIZE)}>Mostrar mais {Math.min(hidden, PAGE_SIZE)}</Button>
        </div>
      )}
    </Card>
  );
}

/** No desenho dos números e da lista, para a tela não pular na troca de mês. */
function MonthSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6 lg:gap-8">
      <span className="sr-only">Carregando</span>
      <div className={STATS_GRID}>
        <Skeleton className={cn("h-32 rounded-md", RECEIVED_CELL)} />
        <Skeleton className="h-32 rounded-md" />
        <Skeleton className="h-32 rounded-md" />
        <Skeleton className={cn("h-32 rounded-md", NEW_PATIENTS_CELL)} />
      </div>
      <Skeleton className="h-64 rounded-md" />
    </div>
  );
}

function MonthContent({ month, query }: { month: string; query: ReturnType<typeof useMonthOverview> }) {
  if (query.isPending) return <MonthSkeleton />;
  if (query.isError) {
    return (
      <Card>
        <ErrorState onRetry={() => query.refetch()} />
      </Card>
    );
  }
  const { hasPatients, summary, payments, dueToday } = query.data;
  if (!hasPatients) {
    return (
      <Card>
        <EmptyState
          title="Ainda não há nada para mostrar"
          description="Cadastre seu primeiro paciente. As consultas e os pagamentos dele aparecem aqui, mês a mês."
          actions={
            <Link href="/pacientes/novo" className={buttonClasses("primary")}>
              <Plus aria-hidden="true" className="size-4" />
              Cadastrar paciente
            </Link>
          }
        />
      </Card>
    );
  }
  return (
    <>
      <Stats summary={summary} />
      {dueToday && <DueToday due={dueToday} />}
      {/* A chave volta a lista para o começo na troca de mês. */}
      <Payments key={month} month={month} payments={payments} />
    </>
  );
}

/**
 * Tela do mês: números somando todos os pacientes, o que falta receber hoje e os recebimentos.
 * O mês vem só da URL (`?mes=AAAA-MM`); ausente, futuro ou inválido mostra o atual.
 */
export function MonthView() {
  // A URL é lida antes da data de hoje: na pré-renderização, a leitura suspende.
  const param = pastMonthSchema.safeParse(useSearchParams().get("mes"));
  const currentMonth = toISODate().slice(0, 7);
  const month = param.success ? param.data : currentMonth;
  // Aqui, e não no conteúdo: quando os dados se atualizam, o cabeçalho também recalcula o mês atual.
  const query = useMonthOverview(month);

  return (
    <PageContainer>
      {/* Sempre montado, também ao carregar: a seta clicada não perde o foco. */}
      <PageHeader
        title={MONTH_NAV.label}
        subtitle="Soma de todos os pacientes, inclusive os inativos."
        actions={
          <>
            <MonthSwitcher
              month={month}
              onMonthChange={(m) => window.history.replaceState(null, "", m === currentMonth ? "/mes" : `/mes?mes=${m}`)}
              heading="h2"
              className="min-w-full sm:w-72 sm:min-w-0"
            />
            {query.data?.hasPatients !== false && <MonthDownload month={month} />}
          </>
        }
      />
      <MonthContent month={month} query={query} />
    </PageContainer>
  );
}
