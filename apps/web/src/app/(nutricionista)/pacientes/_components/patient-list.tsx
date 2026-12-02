"use client";

import { ChevronRight, MessageSquareText, Plus, Search, Send, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ACCESS_LABELS } from "@/components/domain/access-badge";
import { PlanStatusBadge } from "@/components/domain/plan-status-badge";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Avatar, avatarTone } from "@/components/ui/avatar";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/input";
import { Meter } from "@/components/ui/meter";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/cn";
import { ageFromBirth, daysSince, fmtDateShort, fmtNumber, fmtPercent, fmtRelative } from "@/lib/format";
import { sendInvite } from "@/lib/mock/actions";
import {
  accessStatus,
  adherence,
  attentionList,
  lastCheckIn,
  listPatients,
  planSummary,
  recentNote,
  type AttentionEntry,
  type PatientListFilter,
} from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import type { MockDb, Patient } from "@/lib/mock/types";
import { attentionDetail } from "@/components/domain/attention";
import { InviteQueueDialog } from "./invite-queue-dialog";
import type { ListParams } from "./list-params";

const PAGE_SIZE = 20;
/** Observação de check-in nos últimos N dias ganha o ícone de mensagem na linha. */
const NOTE_DAYS = 3;

type Situation = NonNullable<PatientListFilter["situation"]>;

const PLAN_OPTIONS: { value: ListParams["plan"]; label: string }[] = [
  { value: "todos", label: "Plano: todos" },
  { value: "publicado", label: "Publicado" },
  { value: "rascunho", label: "Rascunho" },
  { value: "sem-plano", label: "Sem plano" },
  { value: "nao-lido", label: "Não lido" },
];

const ACCESS_OPTIONS: { value: ListParams["access"]; label: string }[] = [
  { value: "todos", label: "Acesso: todos" },
  { value: "sem-convite", label: ACCESS_LABELS["sem-convite"] },
  { value: "convite-pendente", label: ACCESS_LABELS["convite-pendente"] },
  { value: "convite-expirado", label: ACCESS_LABELS["convite-expirado"] },
  { value: "ativo", label: ACCESS_LABELS.ativo },
];

const SORT_OPTIONS: { value: ListParams["sort"]; label: string }[] = [
  { value: "nome", label: "Ordenar: nome" },
  { value: "adesao", label: "Menor adesão" },
  { value: "checkin", label: "Último check-in mais antigo" },
];

/** Focos que vêm da lista de atenção: a linha mostra o motivo. */
const REASON_FOCUS: ListParams["focus"][] = ["atencao", "sem-checkin", "pouco-registro", "nao-lido"];

const ADHERENCE_HELP = "Seguidas: segui e em parte (conta como meia) entre as refeições registradas. Registro: refeições registradas entre as previstas desde a publicação do plano.";

// Celular: cartão em 2 linhas; tablet e 1024px: com Último check-in; a partir de 1280px: também Acesso.
// A coluna do plano tem largura fixa para o selo não invadir a adesão. A seleção fica fora do link, à esquerda.
const ROW_GRID = cn(
  "grid grid-cols-[minmax(0,auto)_minmax(0,1fr)_24px] gap-x-4 gap-y-2 [grid-template-areas:'who_who_chev'_'plan_adh_chev']",
  "sm:grid-cols-[minmax(0,2fr)_136px_minmax(0,1.4fr)_minmax(0,1fr)_24px] sm:[grid-template-areas:none]",
  "xl:grid-cols-[minmax(0,2.4fr)_136px_minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_24px]",
);
const SELECT_CELL = "grid w-12 shrink-0 place-items-center self-stretch sm:w-14";

function countLabel(n: number, one: string, many: string): string {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

/** Paciente que pode receber convite pela fila (sem acesso ativo). */
function invitable(patient: Patient): boolean {
  const s = accessStatus(patient);
  return s === "sem-convite" || s === "convite-expirado" || s === "convite-pendente";
}

function AdherenceCell({ db, patient, hasPlan }: { db: MockDb; patient: Patient; hasPlan: boolean }) {
  const a = adherence(db, patient.id, 7);
  if (!hasPlan && a.followedPct === null) return <span className="type-body-sm text-text-tertiary">—</span>;
  const lowCoverage = a.coverage !== null && a.coverage < 40;
  const coverageLine = a.coverage !== null && (
    <span className={cn("type-caption tabular-nums", lowCoverage ? "text-warning-text" : "text-text-tertiary")}>registro {fmtPercent(a.coverage)}</span>
  );
  if (a.followedPct === null) {
    return (
      <span className="flex flex-col">
        <span className="type-body-sm text-text-tertiary">Sem check-ins</span>
        {coverageLine}
      </span>
    );
  }
  const low = a.followedPct < 50;
  return (
    <span className="flex min-w-0 flex-col" title={ADHERENCE_HELP}>
      <span className="flex min-w-0 items-center gap-4">
        <Meter
          value={a.followedPct}
          max={100}
          colorClass={low ? "bg-warning" : "bg-primary"}
          label={`Seguidas em 7 dias: ${fmtPercent(a.followedPct)}`}
          className="max-w-[120px] flex-1"
        />
        <span className={cn("type-body-sm tabular-nums", low ? "text-warning-text" : "text-text")}>{fmtPercent(a.followedPct)}</span>
      </span>
      {coverageLine}
    </span>
  );
}

type RowProps = {
  db: MockDb;
  patient: Patient;
  /** Motivo de atenção, mostrado no lugar da linha de apoio. */
  entry: AttentionEntry | undefined;
  selected: boolean;
  onToggle: (id: string) => void;
};

function PatientRow({ db, patient, entry, selected, onToggle }: RowProps) {
  const summary = planSummary(db, patient.id);
  const last = lastCheckIn(db, patient.id);
  const note = recentNote(db, patient.id, NOTE_DAYS);
  const age = ageFromBirth(patient.birthDate);
  const about = [age !== null ? `${age} anos` : null, patient.objective || null].filter(Boolean).join(" · ") || "—";
  const access = accessStatus(patient);
  const lastDays = last ? daysSince(last.at) : 0;
  const lastLate = last !== null && lastDays >= db.settings.inactivityDays;

  return (
    <li className="flex border-b border-border last:border-b-0">
      {invitable(patient) ? (
        <label className={cn(SELECT_CELL, "cursor-pointer")}>
          <input type="checkbox" checked={selected} onChange={() => onToggle(patient.id)} className="size-4 accent-primary" />
          <span className="sr-only">Selecionar {patient.name}</span>
        </label>
      ) : (
        <span aria-hidden="true" className={SELECT_CELL} />
      )}
      <Link
        href={`/pacientes/${patient.id}`}
        className={cn(ROW_GRID, "min-h-18 min-w-0 flex-1 items-center py-4 pr-4 transition-colors duration-150 ease-out hover:bg-surface-muted sm:py-2 sm:pr-6")}
      >
        <span className="flex min-w-0 items-center gap-4 [grid-area:who] sm:[grid-area:auto]">
          <Avatar name={patient.name} tone={avatarTone(patient.id)} />
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium" title={patient.name}>
                {patient.name}
              </span>
              {note && (
                <span title={`Observação de ${fmtRelative(note.at)}: “${note.note}”`} className="flex shrink-0 text-primary">
                  <MessageSquareText aria-hidden="true" className="size-4" />
                  <span className="sr-only">Tem observação nos últimos {NOTE_DAYS} dias</span>
                </span>
              )}
            </span>
            {entry ? (
              <span className="flex min-w-0">{attentionDetail(db, entry).badge}</span>
            ) : (
              <span className="truncate type-body-sm text-text-tertiary" title={about}>
                {about}
              </span>
            )}
          </span>
        </span>
        <span className="flex [grid-area:plan] sm:[grid-area:auto]">
          <PlanStatusBadge status={summary.listStatus} />
        </span>
        <span className="flex min-w-0 items-center [grid-area:adh] sm:[grid-area:auto]">
          <AdherenceCell db={db} patient={patient} hasPlan={summary.current !== null} />
        </span>
        <span className={cn("hidden type-body-sm tabular-nums sm:block", !last ? "text-text-tertiary" : lastLate ? "text-warning-text" : "text-text-secondary")}>
          {!last ? "—" : lastLate ? `${fmtDateShort(last.at)} · há ${lastDays} dias` : fmtRelative(last.at)}
        </span>
        <span
          className={cn(
            "hidden type-body-sm xl:block",
            access === "convite-pendente" || access === "convite-expirado" ? "text-warning-text" : "text-text-secondary",
          )}
        >
          {ACCESS_LABELS[access]}
        </span>
        <ChevronRight aria-hidden="true" className="size-6 text-text-tertiary [grid-area:chev] sm:[grid-area:auto]" strokeWidth={1.5} />
      </Link>
    </li>
  );
}

/**
 * Lista de pacientes com busca, situação, foco, plano, acesso, ordenação, adesão e paginação de 20.
 * Seleção múltipla dos pacientes sem acesso ativo para convidar em lote.
 */
export function PatientList({ initial }: { initial: ListParams }) {
  const db = useDb();
  const [query, setQuery] = useState("");
  const [situation, setSituation] = useState<Situation>("ativos");
  const [plan, setPlan] = useState(initial.plan);
  const [focus, setFocus] = useState(initial.focus);
  const [access, setAccess] = useState(initial.access);
  const [sort, setSort] = useState(initial.sort);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [queue, setQueue] = useState<string[] | null>(null);

  // Mantém foco, acesso, plano e ordem na URL (sem navegar), para recarregar ou compartilhar a mesma visão.
  useEffect(() => {
    const url = new URL(window.location.href);
    const entries: [string, string, string][] = [
      ["foco", focus, "todos"],
      ["acesso", access, "todos"],
      ["plano", plan, "todos"],
      ["ordem", sort, "nome"],
    ];
    for (const [key, value, fallback] of entries) {
      if (value === fallback) url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    const next = url.pathname + url.search;
    if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, "", next);
  }, [focus, access, plan, sort]);

  const activeCount = db.patients.filter((p) => p.active).length;
  const inactiveCount = db.patients.length - activeCount;
  const attention = attentionList(db);
  const reasons = REASON_FOCUS.includes(focus) ? new Map(attention.map((e) => [e.patient.id, e])) : null;
  const filtered = listPatients(db, { query, situation, plan, focus, access, sort });
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE_SIZE;
  const rows = filtered.slice(start, start + PAGE_SIZE);
  const filtersOn = query.trim() !== "" || situation !== "ativos" || plan !== "todos" || focus !== "todos" || access !== "todos";
  const pageInvitable = rows.filter(invitable);
  const allPageSelected = pageInvitable.length > 0 && pageInvitable.every((p) => selected.has(p.id));
  const selectedPatients = db.patients.filter((p) => selected.has(p.id) && invitable(p));

  const focusOptions: { value: ListParams["focus"]; label: string }[] = [
    { value: "todos", label: "Foco: todos" },
    { value: "atencao", label: `Precisa de atenção (${fmtNumber(attention.length)})` },
    { value: "sem-checkin", label: `Sem check-in há ${db.settings.inactivityDays}+ dias` },
    { value: "pouco-registro", label: "Pouco registro" },
    { value: "nao-lido", label: "Plano não lido" },
    { value: "sem-plano", label: "Sem plano publicado" },
  ];

  /** Troca um filtro e volta para a primeira página. */
  function change<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setPage(0);
    };
  }

  function clearFilters() {
    setQuery("");
    setSituation("ativos");
    setPlan("todos");
    setFocus("todos");
    setAccess("todos");
    setPage(0);
  }

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePage() {
    setSelected((s) => {
      const next = new Set(s);
      for (const p of pageInvitable) {
        if (allPageSelected) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  }

  /** Gera o link de quem não tem convite pendente e abre a fila na ordem da lista. */
  function inviteSelected() {
    const order = new Map(filtered.map((p, i) => [p.id, i]));
    const ids = selectedPatients
      .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
      .map((p) => p.id);
    for (const p of selectedPatients) {
      if (accessStatus(p) !== "convite-pendente") sendInvite(p.id, "link");
    }
    setQueue(ids);
  }

  const header = (
    <PageHeader
      title="Pacientes"
      subtitle={`${countLabel(activeCount, "ativo", "ativos")} · ${countLabel(inactiveCount, "inativo", "inativos")}`}
      actions={
        <>
          <Link href="/pacientes/importar" className={buttonClasses("secondary")}>
            <Upload aria-hidden="true" className="size-4" />
            Importar planilha
          </Link>
          <Link href="/pacientes/novo" className={buttonClasses("primary")}>
            <Plus aria-hidden="true" className="size-4" />
            Novo paciente
          </Link>
        </>
      }
    />
  );

  if (db.patients.length === 0) {
    return (
      <PageContainer>
        {header}
        <Card>
          <EmptyState
            title="Nenhum paciente ainda"
            description="Cadastre um paciente de cada vez ou traga a sua lista de uma planilha CSV."
            actions={
              <>
                <Link href="/pacientes/novo" className={buttonClasses("primary")}>
                  <Plus aria-hidden="true" className="size-4" />
                  Novo paciente
                </Link>
                <Link href="/pacientes/importar" className={buttonClasses("secondary")}>
                  <Upload aria-hidden="true" className="size-4" />
                  Importar planilha
                </Link>
              </>
            }
          />
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {header}
      <Card padding="flush" aria-label="Lista de pacientes">
        <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex h-12 min-w-0 flex-[1_1_280px] items-center gap-2 rounded-sm border border-border-strong bg-surface px-4 focus-within:border-primary sm:h-10">
              <span className="sr-only">Buscar por nome</span>
              <Search aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
              <input
                type="search"
                placeholder="Buscar por nome"
                value={query}
                onChange={(e) => change(setQuery)(e.target.value)}
                className="h-full min-w-0 flex-1 bg-transparent type-body text-text outline-none placeholder:text-text-tertiary"
              />
            </label>
            <Segmented
              label="Situação"
              value={situation}
              onChange={change(setSituation)}
              options={[
                { value: "ativos", label: "Ativos" },
                { value: "inativos", label: "Inativos" },
                { value: "todos", label: "Todos" },
              ]}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Select aria-label="Foco" value={focus} onChange={(e) => change(setFocus)(e.target.value as ListParams["focus"])}>
              {focusOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
            <Select aria-label="Status do plano" value={plan} onChange={(e) => change(setPlan)(e.target.value as ListParams["plan"])}>
              {PLAN_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
            <Select aria-label="Acesso" value={access} onChange={(e) => change(setAccess)(e.target.value as ListParams["access"])}>
              {ACCESS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
            <Select aria-label="Ordenar por" value={sort} onChange={(e) => change(setSort)(e.target.value as ListParams["sort"])}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {selectedPatients.length > 0 && (
          <div className="flex flex-wrap items-center gap-4 border-b border-border bg-primary-subtle px-4 py-2 sm:px-6">
            <span className="type-body-sm font-medium text-text tabular-nums" aria-live="polite">
              {countLabel(selectedPatients.length, "selecionado", "selecionados")}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={inviteSelected}>
                <Send aria-hidden="true" className="size-4" />
                Convidar selecionados
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Limpar seleção
              </Button>
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <EmptyState
            compact
            title={query.trim() ? `Nenhum paciente encontrado para "${query.trim()}"` : "Nenhum paciente com esses filtros"}
            description="Confira a grafia ou mude os filtros."
            actions={
              filtersOn && (
                <Button variant="secondary" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="hidden h-12 items-center border-b border-border bg-surface-muted sm:flex">
              {pageInvitable.length > 0 ? (
                <label className={cn(SELECT_CELL, "cursor-pointer")}>
                  <input type="checkbox" checked={allPageSelected} onChange={togglePage} className="size-4 accent-primary" />
                  <span className="sr-only">Selecionar os pacientes sem acesso desta página</span>
                </label>
              ) : (
                <span aria-hidden="true" className={SELECT_CELL} />
              )}
              <div aria-hidden="true" className={cn(ROW_GRID, "min-w-0 flex-1 items-center pr-6 type-body-sm font-medium text-text-secondary")}>
                <span>Paciente</span>
                <span>Plano</span>
                <span title={ADHERENCE_HELP}>Adesão · 7 dias</span>
                <span>Último check-in</span>
                <span className="hidden xl:block">Acesso</span>
                <span />
              </div>
            </div>
            <ul>
              {rows.map((p) => (
                <PatientRow key={p.id} db={db} patient={p} entry={reasons?.get(p.id)} selected={selected.has(p.id)} onToggle={toggle} />
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border px-4 py-4 sm:px-6">
              <span className="type-body-sm text-text-tertiary tabular-nums" aria-live="polite">
                Mostrando {fmtNumber(start + 1)}–{fmtNumber(start + rows.length)} de {fmtNumber(filtered.length)}
              </span>
              {pages > 1 && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>
                    Anterior
                  </Button>
                  <Button size="sm" variant="secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                    Próxima
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </Card>

      <InviteQueueDialog
        key={queue?.join("|") ?? "fechado"}
        open={queue !== null}
        patientIds={queue ?? []}
        onClose={() => {
          setQueue(null);
          setSelected(new Set());
        }}
      />
    </PageContainer>
  );
}
