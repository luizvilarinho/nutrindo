"use client";

import { ChevronRight, Download, Eye, EyeOff, MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { AccessBadge } from "@/components/domain/access-badge";
import { NewPlanDialog } from "@/components/domain/new-plan-dialog";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PlanStatusBadge } from "@/components/domain/plan-status-badge";
import { PageContainer } from "@/components/page-container";
import { Alert } from "@/components/ui/alert";
import { Avatar, avatarTone } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { TabsNav, TabsNavView, type TabItem } from "@/components/ui/tabs-nav";
import { errorMessage, isNotFound } from "@/lib/api/errors";
import { useCreateInvite, useRevokeInvite } from "@/lib/api/invites";
import { usePatient, useSetHideNumbers, useSetPatientActive } from "@/lib/api/patients";
import { useViewer } from "@/lib/api/viewer";
import { ageFromBirth, firstName, fmtDateShort, fmtMonthYear, fmtTime } from "@/lib/format";
import { inviteUrl } from "@/lib/links";
import { genericShareText, planShareText, whatsappUrl } from "@/lib/whatsapp";
import { fmtCents } from "@nutrindo/core";
import { usePatientListHref } from "../../_components/list-href";
import { remainingLabel } from "../_lib/care";
import { EditPatientDialog, InviteDialog } from "./patient-dialogs";

const SAVE_ERROR = "Não foi possível salvar. Tente de novo.";

/** Selo que leva à aba Consultas: a área de toque passa da borda do selo até 48px de altura. */
const BADGE_LINK = "relative inline-flex rounded-sm underline-offset-2 after:absolute after:inset-x-0 after:-inset-y-3 hover:underline";

/**
 * `?convite=1`: o diálogo de convite abre sozinho depois do cadastro com convite (fluxo de "Novo paciente").
 * `?convite=sem-email`: idem, com o aviso de que o e-mail não saiu.
 */
function inviteParam(): "1" | "sem-email" | null {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("convite");
  return v === "1" || v === "sem-email" ? v : null;
}

/** Tira o `?convite=1` da URL sem navegar, para um recarregamento não reabrir o diálogo. */
function clearInviteParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("convite")) return;
  url.searchParams.delete("convite");
  window.history.replaceState(null, "", url.pathname + url.search);
}

/** Cabeçalho, avisos, ações e abas da página do paciente. */
export function PatientLayout({ patientId, children }: { patientId: string; children: ReactNode }) {
  const query = usePatient(patientId);
  const viewer = useViewer();
  const nutritionistName = viewer.data?.nutritionist?.name ?? "";
  const setActive = useSetPatientActive();
  const setHide = useSetHideNumbers();
  const createInvite = useCreateInvite();
  const revoke = useRevokeInvite();
  const listHref = usePatientListHref();
  // No servidor sai null; no cliente lê a URL (até os dados chegarem, a tela é só o esqueleto).
  const [initialInvite] = useState(inviteParam);
  const [inviteOpen, setInviteOpen] = useState(initialInvite !== null);
  const [inviteEmailFailed, setInviteEmailFailed] = useState(initialInvite === "sem-email");
  const [editOpen, setEditOpen] = useState(false);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const toast = useToast();

  useEffect(clearInviteParam, []);

  // A aba já monta enquanto o cabeçalho carrega: as consultas dela saem junto com a do paciente.
  if (query.isPending) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-2" aria-busy="true">
          <span className="sr-only">Carregando</span>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-10 w-64" />
        </div>
        {children}
      </PageContainer>
    );
  }

  if (query.isError && !isNotFound(query.error)) {
    return (
      <PageContainer>
        <ErrorState onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }

  if (!query.data) {
    return (
      <PageContainer>
        <NotFoundState
          title="Paciente não encontrado"
          description="O cadastro pode ter sido removido ou o endereço está incorreto."
          backHref={listHref}
          backLabel="Voltar para Pacientes"
        />
      </PageContainer>
    );
  }

  const { patient, overview, care } = query.data;
  const { current, drafts } = overview.plans;
  const status = overview.access;
  const invite = patient.invite;
  const age = ageFromBirth(patient.birthDate);
  const subtitle = [
    age != null ? `${age} anos` : null,
    patient.objective || null,
    `paciente desde ${fmtMonthYear(patient.createdAt)}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const shareText = current ? planShareText(patient, nutritionistName) : genericShareText(patient, nutritionistName);
  const base = `/pacientes/${patient.id}`;
  const tabs: TabItem[] = [
    { href: base, label: "Resumo", exact: true },
    { href: `${base}/anamnese`, label: "Anamnese" },
    { href: `${base}/avaliacoes`, label: "Avaliações" },
    { href: `${base}/metas`, label: "Metas" },
    { href: `${base}/planos`, label: "Planos" },
    { href: `${base}/adesao`, label: "Adesão" },
    { href: `${base}/consultas`, label: "Consultas" },
  ];

  /** Ação de um clique: em erro, o aviso padrão. */
  const onError = () => toast(SAVE_ERROR, "info");

  function resendInvite() {
    const channel = patient.email ? (invite?.channel ?? "email") : "link";
    createInvite.mutate(
      { patientId: patient.id, channel },
      {
        onSuccess: (r) => {
          setInviteEmailFailed(channel === "email" && !r.emailSent);
          setInviteOpen(true);
        },
        onError,
      },
    );
  }

  function changeActive(active: boolean) {
    setActive.mutate({ id: patient.id, active }, { onError: (e) => toast(errorMessage(e, SAVE_ERROR), "info") });
  }

  function changeHideNumbers(hide: boolean) {
    setHide.mutate({ id: patient.id, hide }, { onError });
  }

  const menuItems: MenuItem[] = [{ label: "Editar dados", onSelect: () => setEditOpen(true) }];
  if (patient.active) {
    if (invite?.status === "pendente") {
      menuItems.push(
        { label: "Ver convite", onSelect: () => setInviteOpen(true) },
        { label: "Reenviar convite", onSelect: resendInvite },
        { label: "Revogar convite", onSelect: () => setRevokeOpen(true) },
      );
    } else if (invite?.status !== "aceito") {
      menuItems.push({ label: "Enviar convite", onSelect: () => setInviteOpen(true) });
    }
  }
  menuItems.push(
    patient.hideNumbers
      ? { label: "Mostrar calorias e macros para este paciente", icon: Eye, onSelect: () => changeHideNumbers(false) }
      : { label: "Ocultar calorias e macros para este paciente", icon: EyeOff, onSelect: () => changeHideNumbers(true) },
    patient.active
      ? { label: "Desativar paciente", tone: "danger", onSelect: () => setDeactivateOpen(true) }
      : { label: "Reativar paciente", onSelect: () => changeActive(true) },
  );

  return (
    <PageContainer>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-col gap-4">
          <nav aria-label="Trilha" className="flex items-center gap-2 type-body-sm text-text-tertiary">
            <Link href={listHref} className="font-medium text-primary hover:underline">
              Pacientes
            </Link>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
            <span aria-current="page" className="min-w-0 truncate" title={patient.name}>
              {patient.name}
            </span>
          </nav>
          <div className="flex min-w-0 items-start gap-6">
            <Avatar name={patient.name} size="lg" tone={avatarTone(patient.id)} className="hidden sm:grid" />
            <div className="flex min-w-0 flex-col gap-2">
              <h1 className="line-clamp-2 break-words type-h2">{patient.name}</h1>
              <p className="type-body-sm text-text-secondary">{subtitle}</p>
              <div className="flex flex-wrap items-center gap-2">
                {status === "ativo" ? <Badge tone="success">Acesso ativo</Badge> : <AccessBadge status={status} />}
                {current ? (
                  <Badge tone="neutral">Plano publicado em {fmtDateShort(current.publishedAt ?? current.updatedAt)}</Badge>
                ) : (
                  <PlanStatusBadge status={drafts.length ? "rascunho" : "sem-plano"} />
                )}
                {current &&
                  (current.firstOpenedAt ? (
                    <Badge tone="info" icon={Eye}>
                      Lido em {fmtDateShort(current.firstOpenedAt)}, {fmtTime(current.firstOpenedAt)}
                    </Badge>
                  ) : (
                    <Badge tone="neutral" icon={EyeOff}>
                      Ainda não abriu o plano
                    </Badge>
                  ))}
                {patient.hideNumbers && <Badge tone="neutral">Calorias e macros ocultos para o paciente</Badge>}
                {care.remaining > 0 && (
                  <Link href={`${base}/consultas`} className={BADGE_LINK}>
                    <Badge tone="neutral">
                      {remainingLabel(care.remaining, care.total)}
                      {care.total !== null && " consultas"}
                    </Badge>
                  </Link>
                )}
                {care.dueCents > 0 && (
                  <Link href={`${base}/consultas`} className={BADGE_LINK}>
                    <Badge tone="warning">Falta receber {fmtCents(care.dueCents)}</Badge>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={whatsappUrl(patient.phone, shareText)} target="_blank" rel="noreferrer" className={buttonClasses("secondary", "md", "flex-1 sm:flex-none")}>
            <MessageCircle aria-hidden="true" className="size-4" />
            WhatsApp
          </a>
          {current && (
            <Link href={`/planos/${current.id}/pdf`} className={buttonClasses("secondary", "md", "hidden sm:inline-flex")}>
              <Download aria-hidden="true" className="size-4" />
              PDF
            </Link>
          )}
          {patient.active && (
            <Button variant={current ? "secondary" : "primary"} className="flex-1 sm:flex-none" onClick={() => setNewPlanOpen(true)}>
              <Plus aria-hidden="true" className="size-4" />
              Novo plano
            </Button>
          )}
          <Menu label="Mais ações do paciente" items={menuItems} variant="secondary" />
        </div>
      </div>

      {!patient.active && (
        <Alert
          tone="info"
          title="Paciente inativo"
          action={
            <Button variant="secondary" size="sm" disabled={setActive.isPending} onClick={() => changeActive(true)}>
              {setActive.isPending ? "Reativando…" : "Reativar"}
            </Button>
          }
        >
          Não aparece na lista de ativos e não consegue entrar no Nutrindo. Os dados e planos continuam guardados.
        </Alert>
      )}
      {patient.active && invite?.status === "pendente" && (
        <Alert
          tone="info"
          action={
            <>
              <Button variant="secondary" size="sm" disabled={createInvite.isPending} onClick={resendInvite}>
                {createInvite.isPending ? "Reenviando…" : "Reenviar convite"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  navigator.clipboard
                    ?.writeText(inviteUrl(invite.token))
                    .then(() => toast("Link copiado."))
                    .catch(() => {})
                }
              >
                Copiar link
              </Button>
            </>
          }
        >
          Convite enviado em {fmtDateShort(invite.sentAt)} e ainda não aceito. {firstName(patient.name)} só vê o plano depois de aceitar.
        </Alert>
      )}
      {patient.active && invite?.status === "expirado" && (
        <Alert
          tone="warning"
          action={
            <Button variant="secondary" size="sm" disabled={createInvite.isPending} onClick={resendInvite}>
              {createInvite.isPending ? "Reenviando…" : "Reenviar convite"}
            </Button>
          }
        >
          O convite enviado em {fmtDateShort(invite.sentAt)} expirou.
        </Alert>
      )}

      <Suspense fallback={<TabsNavView items={tabs} label="Seções do paciente" pathname={null} />}>
        <TabsNav items={tabs} label="Seções do paciente" />
      </Suspense>

      {children}

      <EditPatientDialog open={editOpen} onClose={() => setEditOpen(false)} patient={patient} />
      <InviteDialog
        key={inviteOpen ? `aberto-${inviteEmailFailed}` : "fechado"}
        open={inviteOpen}
        onClose={() => {
          setInviteOpen(false);
          setInviteEmailFailed(false);
        }}
        patient={patient}
        emailFailed={inviteEmailFailed}
      />
      <NewPlanDialog open={newPlanOpen} onClose={() => setNewPlanOpen(false)} patientId={patient.id} />
      <ConfirmDialog
        open={deactivateOpen}
        onClose={() => setDeactivateOpen(false)}
        title={`Desativar ${patient.name}?`}
        description="O paciente sai da lista de ativos e deixa de entrar no Nutrindo. Os dados e planos ficam guardados e você pode reativar quando quiser."
        confirmLabel="Desativar"
        tone="danger"
        onConfirm={() => changeActive(false)}
      />
      <ConfirmDialog
        open={revokeOpen}
        onClose={() => setRevokeOpen(false)}
        title="Revogar o convite?"
        description={`O link enviado a ${patient.name} deixa de funcionar. Você pode gerar um convite novo quando quiser.`}
        confirmLabel="Revogar convite"
        tone="danger"
        onConfirm={() => revoke.mutate({ patientId: patient.id }, { onError })}
      />
    </PageContainer>
  );
}
