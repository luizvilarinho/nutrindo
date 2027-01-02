"use client";

import { Download, Eye, EyeOff, MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { DraftGoalDialog, draftGoalChoice } from "@/components/domain/draft-goal-dialog";
import { NewPlanDialog } from "@/components/domain/new-plan-dialog";
import { PlanEndDialog } from "@/components/domain/plan-end-dialog";
import { Avatar, avatarTone } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { ErrorState } from "@/components/ui/error-state";
import { Menu } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { usePatient, usePatientList } from "@/lib/api/patients";
import { errorMessage } from "@/lib/api/errors";
import { useCreateDraftFrom, useDeleteDraft, useDuplicatePlan, useEditPlan, usePlanList, useUnpublishPlan } from "@/lib/api/plans";
import { useViewer } from "@/lib/api/viewer";
import { cn } from "@/lib/cn";
import { matchesText, type PlanListItem } from "@nutrindo/core";
import { firstName, fmtDateFull, fmtDateShort, fmtKcal, fmtTime, planKcalText, toISODate } from "@/lib/format";
import { planShareText, whatsappUrl } from "@/lib/whatsapp";
import { currentGoal } from "../_lib/patient";

const HISTORY_PAGE = 5;
const SAVE_ERROR = "Não foi possível salvar. Tente de novo.";

function ReadBadge({ plan }: { plan: Pick<PlanListItem, "firstOpenedAt"> }) {
  return plan.firstOpenedAt ? (
    <Badge tone="info" icon={Eye}>
      Lido em {fmtDateShort(plan.firstOpenedAt)}, {fmtTime(plan.firstOpenedAt)}
    </Badge>
  ) : (
    <Badge tone="neutral" icon={EyeOff}>
      Não lido
    </Badge>
  );
}

function Row({ title, meta, badges, actions }: { title: string; meta: ReactNode; badges?: ReactNode; actions: ReactNode }) {
  return (
    <li className="flex flex-col gap-4 border-t border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="flex min-w-0 flex-col gap-2">
        <span className="truncate font-medium" title={title}>
          {title}
        </span>
        <span className="type-body-sm tabular-nums text-text-secondary">{meta}</span>
        {badges && <div className="flex flex-wrap gap-2">{badges}</div>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
    </li>
  );
}

function TabSkeleton() {
  return (
    <div className="flex flex-col gap-4 lg:gap-6" aria-busy="true">
      <span className="sr-only">Carregando</span>
      <Skeleton className="h-40 rounded-md" />
      <Skeleton className="h-32 rounded-md" />
      <Skeleton className="h-32 rounded-md" />
    </div>
  );
}

export function PlansTab({ patientId }: { patientId: string }) {
  const router = useRouter();
  const toast = useToast();
  const patientQuery = usePatient(patientId);
  const list = usePlanList(patientId);
  const viewer = useViewer();
  const createDraftFrom = useCreateDraftFrom();
  const removeDraft = useDeleteDraft();
  const editPlan = useEditPlan();
  const unpublish = useUnpublishPlan();
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [goalChoiceId, setGoalChoiceId] = useState<string | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);

  // O layout do paciente já trata "não encontrado" e falha ao carregar o paciente.
  if (!patientQuery.data) return patientQuery.isPending ? <TabSkeleton /> : null;
  if (list.isPending) return <TabSkeleton />;
  if (list.isError) {
    return (
      <Card>
        <ErrorState compact onRetry={() => list.refetch()} />
      </Card>
    );
  }

  const { patient } = patientQuery.data;
  const { current, drafts, history } = list.data;
  const goal = currentGoal(patient);
  const toDelete = drafts.find((d) => d.id === deleteId) ?? null;
  const nutritionistName = viewer.data?.nutritionist?.name ?? "";

  function createDraft(planId: string, choice: "paciente" | "plano") {
    if (createDraftFrom.isPending) return;
    createDraftFrom.mutate(
      { planId, goal: choice },
      { onSuccess: ({ id }) => router.push(`/planos/${id}`), onError: () => toast(SAVE_ERROR, "info") },
    );
  }

  const openEdit = current ? (drafts.find((d) => d.editOf === current.id) ?? null) : null;

  const discardsEdit = toDelete !== null && toDelete.id === openEdit?.id;

  function startEdit() {
    if (!current || editPlan.isPending) return;
    editPlan.mutate(
      { planId: current.id },
      { onSuccess: ({ id }) => router.push(`/planos/${id}`), onError: (e) => toast(errorMessage(e, SAVE_ERROR), "info") },
    );
  }

  /** Novo rascunho a partir de um plano: pergunta qual meta usar quando a do plano difere da atual. */
  function draftFrom(plan: PlanListItem) {
    const choice = draftGoalChoice(plan.goal, goal);
    if (choice === "perguntar") setGoalChoiceId(plan.id);
    else createDraft(plan.id, choice);
  }
  const goalChoicePlan = goalChoiceId ? ([current, ...history].find((p) => p?.id === goalChoiceId) ?? null) : null;

  const kcalLine = (plan: PlanListItem) => {
    const kcal = planKcalText(plan);
    return plan.goal ? `${kcal} · meta ${fmtKcal(plan.goal.kcal)}` : `${kcal} · sem meta`;
  };

  if (!current && drafts.length === 0 && history.length === 0) {
    return (
      <Card>
        <EmptyState
          compact
          title="Nenhum plano ainda"
          description={patient.active ? "Crie o primeiro plano em branco, a partir de um modelo ou de outro paciente." : "Reative o paciente para criar um plano."}
          actions={
            patient.active && (
              <Button variant="primary" onClick={() => setNewPlanOpen(true)}>
                <Plus aria-hidden="true" className="size-4" />
                Novo plano
              </Button>
            )
          }
        />
        <NewPlanDialog open={newPlanOpen} onClose={() => setNewPlanOpen(false)} patientId={patient.id} />
      </Card>
    );
  }

  const visibleHistory = showAllHistory ? history : history.slice(0, HISTORY_PAGE);

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <Card aria-labelledby="plano-vigente">
        <CardHeader
          id="plano-vigente"
          title="Plano vigente"
          action={
            patient.active && (
              <Button variant="secondary" onClick={() => setNewPlanOpen(true)}>
                <Plus aria-hidden="true" className="size-4" />
                Novo plano
              </Button>
            )
          }
        />
        {current ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 flex-col gap-2">
              <span className="truncate type-body-lg font-semibold" title={current.title}>
                {current.title}
              </span>
              <span className="type-body-sm tabular-nums text-text-secondary">
                Publicado em {fmtDateFull(current.publishedAt ?? current.updatedAt)} · {current.mealCount} refeições
              </span>
              <span className="type-body-sm tabular-nums text-text-secondary">{kcalLine(current)}</span>
              {current.endsOn && (
                <span className="type-body-sm tabular-nums text-text-secondary">
                  {current.endsOn < toISODate() ? "Terminou em" : "Vai até"} {fmtDateFull(current.endsOn)}
                </span>
              )}
              <div className="flex flex-wrap gap-2">
                <ReadBadge plan={current} />
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {patient.active && (
                <Button variant="primary" onClick={startEdit} disabled={editPlan.isPending}>
                  {openEdit ? "Continuar edição" : "Editar plano"}
                </Button>
              )}
              <Link href={`/planos/${current.id}`} className={buttonClasses("secondary")}>
                Abrir
              </Link>
              <span className="hidden sm:flex">
                <Link href={`/planos/${current.id}/pdf`} className={buttonClasses("secondary")}>
                  <Download aria-hidden="true" className="size-4" />
                  PDF
                </Link>
              </span>
              <a
                href={whatsappUrl(patient.phone, planShareText(patient, nutritionistName))}
                target="_blank"
                rel="noreferrer"
                className={buttonClasses("secondary")}
              >
                <MessageCircle aria-hidden="true" className="size-4" />
                WhatsApp
              </a>
              <Menu
                label={`Mais ações de ${current.title}`}
                variant="secondary"
                className="ml-auto sm:ml-0"
                items={[
                  // Paciente inativo não ganha rascunho novo (como o "Novo plano", que some nesse caso).
                  ...(patient.active ? [{ label: "Criar outro plano a partir deste", onSelect: () => draftFrom(current) }] : []),
                  { label: "Alterar fim do plano", onSelect: () => setEndOpen(true) },
                  { label: "Duplicar para outro paciente", onSelect: () => setDuplicateId(current.id) },
                  { label: "Tirar do ar", tone: "danger", onSelect: () => setUnpublishOpen(true) },
                ]}
              />
            </div>
          </div>
        ) : (
          <p className="type-body-sm text-text-secondary">
            Nenhum plano publicado. {drafts.length > 0 ? "Abra o rascunho e publique quando estiver pronto." : "O paciente não vê nada até você publicar."}
          </p>
        )}
      </Card>

      <PlanEndDialog plan={endOpen ? current : null} onClose={() => setEndOpen(false)} />

      <Card padding="flush" aria-labelledby="rascunhos">
        <CardHeader inset id="rascunhos" title="Rascunhos" description="O paciente não vê rascunhos." />
        {drafts.length === 0 ? (
          <p className="border-t border-border px-4 py-6 type-body-sm text-text-secondary sm:px-6">Nenhum rascunho.</p>
        ) : (
          <ul className="flex flex-col">
            {drafts.map((d) => {
              const goalStatus = d.goalStatus;
              return (
                <Row
                  key={d.id}
                  title={d.title}
                  meta={`Editado em ${fmtDateShort(d.updatedAt)}, ${fmtTime(d.updatedAt)} · ${kcalLine(d)}`}
                  badges={
                    current && d.editOf === current.id ? (
                      <Badge tone="info">Edição do plano vigente</Badge>
                    ) : goalStatus === "desatualizada" ? (
                      <Badge tone="warning">Usa uma meta anterior</Badge>
                    ) : goalStatus === "sem-meta" && goal ? (
                      <Badge tone="warning">Sem meta</Badge>
                    ) : goalStatus === "propria" ? (
                      <Badge tone="neutral">Meta própria do plano</Badge>
                    ) : d.basedOn?.kind === "plano" ? (
                      <Badge tone="neutral">Cópia de um plano</Badge>
                    ) : undefined
                  }
                  actions={
                    <>
                      <Link href={`/planos/${d.id}`} className={buttonClasses("secondary", "sm")}>
                        Abrir
                      </Link>
                      <Button variant="danger" size="sm" onClick={() => setDeleteId(d.id)}>
                        {current && d.editOf === current.id ? "Descartar" : "Excluir"}
                      </Button>
                    </>
                  }
                />
              );
            })}
          </ul>
        )}
      </Card>

      <Card padding="flush" aria-labelledby="historico-planos">
        <CardHeader inset id="historico-planos" title="Histórico de versões" description="Versões que o paciente não vê mais." />
        {history.length === 0 ? (
          <p className="border-t border-border px-4 py-6 type-body-sm text-text-secondary sm:px-6">Nenhuma versão anterior.</p>
        ) : (
          <ul className="flex flex-col">
            {visibleHistory.map((h) => (
              <Row
                key={h.id}
                title={h.title}
                meta={`Publicado em ${fmtDateFull(h.publishedAt ?? h.updatedAt)}${h.archivedAt ? ` · encerrado em ${fmtDateFull(h.archivedAt)}` : ""}`}
                badges={<ReadBadge plan={h} />}
                actions={
                  <>
                    <Link href={`/planos/${h.id}`} className={buttonClasses("secondary", "sm")}>
                      Ver
                    </Link>
                    <span className="hidden sm:flex">
                      <Link href={`/planos/${h.id}/pdf`} className={buttonClasses("ghost", "sm")}>
                        PDF
                      </Link>
                    </span>
                    {patient.active && (
                      <Button variant="ghost" size="sm" onClick={() => draftFrom(h)}>
                        Editar e republicar
                      </Button>
                    )}
                  </>
                }
              />
            ))}
          </ul>
        )}
        {history.length > HISTORY_PAGE && !showAllHistory && (
          <div className="border-t border-border px-4 py-2 sm:px-6">
            <Button variant="ghost" onClick={() => setShowAllHistory(true)}>
              Mostrar mais ({history.length - HISTORY_PAGE})
            </Button>
          </div>
        )}
      </Card>

      <NewPlanDialog open={newPlanOpen} onClose={() => setNewPlanOpen(false)} patientId={patient.id} />
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setDeleteId(null)}
        title={discardsEdit ? "Descartar a edição?" : "Excluir rascunho?"}
        description={
          discardsEdit
            ? `As mudanças que você ainda não publicou serão apagadas. O plano que ${firstName(patient.name)} vê continua no ar.`
            : toDelete
              ? `"${toDelete.title}" será excluído. Isso não pode ser desfeito.`
              : undefined
        }
        confirmLabel={discardsEdit ? "Descartar edição" : "Excluir rascunho"}
        tone="danger"
        onConfirm={() => {
          if (toDelete) removeDraft.mutate({ id: toDelete.id }, { onError: () => toast(SAVE_ERROR, "info") });
        }}
      />
      <ConfirmDialog
        open={unpublishOpen && current !== null}
        onClose={() => setUnpublishOpen(false)}
        title="Tirar o plano do ar?"
        description={`${firstName(patient.name)} deixa de ver o plano na hora. O plano vai para o histórico, e os registros das refeições continuam guardados. Para voltar atrás, use "Editar e republicar" no histórico.${openEdit ? " A edição que você começou continua em Rascunhos." : ""}`}
        confirmLabel="Tirar do ar"
        tone="danger"
        onConfirm={() => {
          if (!current) return;
          unpublish.mutate(
            { id: current.id, revision: current.revision },
            {
              onSuccess: () => toast("Plano tirado do ar."),
              onError: (e) => {
                toast(errorMessage(e, SAVE_ERROR), "info");
                void list.refetch();
              },
            },
          );
        }}
      />
      <DuplicateDialog planId={duplicateId} sourcePatientId={patient.id} onClose={() => setDuplicateId(null)} />
      <DraftGoalDialog
        open={goalChoicePlan !== null}
        onClose={() => setGoalChoiceId(null)}
        planGoal={goalChoicePlan?.goal ?? null}
        patientGoal={goal}
        onConfirm={(choice) => {
          setGoalChoiceId(null);
          if (goalChoicePlan) createDraft(goalChoicePlan.id, choice);
        }}
      />
    </div>
  );
}

/** Duplicar o plano para outro paciente ativo (busca pelo nome). */
function DuplicateDialog({ planId, sourcePatientId, onClose }: { planId: string | null; sourcePatientId: string; onClose: () => void }) {
  return planId ? <DuplicateDialogOpen planId={planId} sourcePatientId={sourcePatientId} onClose={onClose} /> : null;
}

function DuplicateDialogOpen({ planId, sourcePatientId, onClose }: { planId: string; sourcePatientId: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const patients = usePatientList({ situation: "ativos", sort: "nome" });
  const duplicate = useDuplicatePlan();
  const list = (patients.data?.rows ?? []).filter((p) => p.id !== sourcePatientId && matchesText(p.name, query));

  function close() {
    setQuery("");
    setTarget(null);
    onClose();
  }

  function confirm() {
    if (!target || duplicate.isPending) return;
    duplicate.mutate(
      { planId, patientId: target },
      {
        onSuccess: ({ id }) => {
          close();
          router.push(`/planos/${id}`);
        },
        onError: () => toast(SAVE_ERROR, "info"),
      },
    );
  }

  return (
    <Dialog
      open
      onClose={close}
      title="Duplicar para outro paciente"
      description="O plano entra como rascunho do paciente escolhido, com a meta dele e sem a suplementação. Revise as orientações antes de publicar."
      placement="bottom"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!target || duplicate.isPending} onClick={confirm}>
            Criar rascunho
          </Button>
        </>
      }
    >
      <Field label="Paciente">
        <Input type="search" placeholder="Buscar pelo nome" value={query} onChange={(e) => setQuery(e.target.value)} />
      </Field>
      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
        {patients.isPending && (
          <>
            <span className="sr-only">Carregando</span>
            <Skeleton className="h-12 rounded-sm" />
            <Skeleton className="h-12 rounded-sm" />
          </>
        )}
        {patients.isError && <ErrorState compact onRetry={() => patients.refetch()} />}
        {patients.isSuccess && list.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum paciente ativo encontrado.</p>}
        {list.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p.id === target}
            onClick={() => setTarget(p.id)}
            className={cn(
              "flex min-h-12 w-full items-center gap-4 rounded-sm border px-4 py-2 text-left transition-colors duration-150 ease-out",
              p.id === target ? "border-primary bg-primary-subtle" : "border-border bg-surface hover:bg-surface-muted",
            )}
          >
            <Avatar name={p.name} size="sm" tone={avatarTone(p.id)} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium" title={p.name}>
                {p.name}
              </span>
              <span className="truncate type-body-sm text-text-tertiary">{p.objective || "Sem objetivo informado"}</span>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
