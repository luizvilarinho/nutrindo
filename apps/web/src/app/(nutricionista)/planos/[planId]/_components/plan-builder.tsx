"use client";

import { Eye, FileText, MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { DraftGoalDialog, draftGoalChoice } from "@/components/domain/draft-goal-dialog";
import { PlanEndDialog } from "@/components/domain/plan-end-dialog";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PlanStatusBadge } from "@/components/domain/plan-status-badge";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Menu } from "@/components/ui/menu";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { errorMessage, isConflict, isNotFound } from "@/lib/api/errors";
import { useFoodsMap, useRecentFoods } from "@/lib/api/foods";
import { usePatient } from "@/lib/api/patients";
import { useCreateDraftFrom, useEditPlan, usePlan, usePublishPlan, useSetPlanGoal, useSyncPlanGoal } from "@/lib/api/plans";
import { useViewer } from "@/lib/api/viewer";
import { firstName as firstNameOf, fmtDateFull, fmtDateShort, fmtKcal, fmtNumber, fmtTime } from "@/lib/format";
import { whatsappUrl } from "@/lib/whatsapp";
import {
  addBlankMeal,
  addStandardMeals,
  type Food,
  type GoalValues,
  isSortedByTime,
  mealFoodIds,
  type Patient,
  type Plan,
  planGoalStatus,
  type PlanTextField,
  resolveDays,
  sortMealsByTime,
  TACO_CITATION,
  weekAverage,
  withContent,
} from "@nutrindo/core";
import { usePatientListHref } from "../../../pacientes/_components/list-href";
import { currentGoal } from "../../../pacientes/[id]/_lib/patient";
import { planShare } from "../_lib/share";
import { type ServerDraft, useDraft } from "../_lib/use-draft";
import { BuilderContext, type BuilderCtx, type ConfirmRequest, type MeasureRequest, type PublishResult } from "./builder-context";
import { CompositionDialog } from "./composition-dialog";
import { DayTotals } from "./day-totals";
import { DietsCard } from "./diets-card";
import { MealCard } from "./meal-card";
import { MealTemplateDialog } from "./meal-template-dialog";
import { MeasureDialog } from "./measure-dialog";
import { PatientAbout } from "./patient-about";
import { PatientPreviewDialog } from "./patient-preview-dialog";
import { PlanGoalDialog } from "./plan-goal-dialog";
import { PLAN_TEXT_TITLES, PlanTextCard } from "./plan-text-card";
import { PublishDialog } from "./publish-dialog";
import { SaveTemplateDialog } from "./save-template-dialog";
import { TotalsBar } from "./totals-bar";
import { TotalsPanel, totalsTitle } from "./totals-panel";

const SAVE_ERROR = "Não foi possível salvar. Tente de novo.";
const UNSAVED = "O rascunho tem alterações que não foram salvas. Tente de novo em instantes.";

function scrollToMeal(mealId: string | undefined, focusName = false) {
  if (!mealId) return;
  requestAnimationFrame(() => {
    const el = document.getElementById(`meal-${mealId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (focusName) el?.querySelector<HTMLInputElement>("input")?.select();
  });
}

/** Construtor de plano (rascunho) e versão publicada/arquivada somente leitura. */
export function PlanBuilder({ planId }: { planId: string }) {
  const query = usePlan(planId);
  const patientQuery = usePatient(query.data?.plan.patientId ?? null);
  // Alimentos e recentes já saem junto com o paciente (o construtor usa as mesmas consultas).
  useFoodsMap(mealFoodIds(query.data?.plan.meals ?? []));
  useRecentFoods();

  if (isNotFound(query.error)) {
    return (
      <PageContainer>
        <NotFoundState
          title="Plano não encontrado"
          description="Ele pode ter sido excluído ou o endereço está incorreto."
          backHref="/pacientes"
          backLabel="Voltar para Pacientes"
        />
      </PageContainer>
    );
  }
  if (query.isPending || (query.data && patientQuery.isPending)) return <PageSkeleton />;
  if (query.isError || patientQuery.isError) {
    return (
      <PageContainer>
        <Card>
          <ErrorState onRetry={() => void (query.isError ? query.refetch() : patientQuery.refetch())} />
        </Card>
      </PageContainer>
    );
  }

  return (
    <LoadedBuilder
      key={planId}
      server={query.data}
      patient={patientQuery.data?.patient ?? null}
      reload={async () => (await query.refetch()).data ?? null}
    />
  );
}

type LoadedProps = {
  server: ServerDraft;
  patient: Patient | null;
  /** Busca o plano de novo no servidor. */
  reload: () => Promise<ServerDraft | null>;
};

function LoadedBuilder({ server, patient, reload }: LoadedProps) {
  const planId = server.plan.id;
  const router = useRouter();
  const listHref = usePatientListHref();
  const toast = useToast();
  const draft = useDraft(server);
  const plan = draft.plan;
  const viewer = useViewer();
  const recentQuery = useRecentFoods();
  const foodIds = useMemo(() => mealFoodIds(plan.meals), [plan.meals]);
  const fetched = useFoodsMap(foodIds);
  const [extraFoods, setExtraFoods] = useState<Map<string, Food>>(() => new Map());
  const createDraftFrom = useCreateDraftFrom();
  const editPlan = useEditPlan();
  const setGoalMutation = useSetPlanGoal();
  const syncGoalMutation = useSyncPlanGoal();
  const publishMutation = usePublishPlan();

  const [publishOpen, setPublishOpen] = useState(false);
  const [template, setTemplate] = useState<{ mealId: string | null } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [compositionOpen, setCompositionOpen] = useState(false);
  const [mealTplOpen, setMealTplOpen] = useState(false);
  const [draftGoalOpen, setDraftGoalOpen] = useState(false);
  const [totalsOpen, setTotalsOpen] = useState(false);
  const [measure, setMeasure] = useState<MeasureRequest | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [goalKept, setGoalKept] = useState(false);
  const [sessionNoticeClosed, setSessionNoticeClosed] = useState(false);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  /** Textos do publicado já trazidos para este rascunho: mudar uma letra depois não traz o aviso de volta. */
  const [usedTexts, setUsedTexts] = useState<Partial<Record<PlanTextField, string>>>({});
  /** Texto do publicado em edição, com a revisão com que foi aberto; um por vez, porque salvar muda a revisão. */
  const [editingText, setEditingText] = useState<{ field: PlanTextField; revision: number } | null>(null);

  // Os da lista do servidor valem mais que os guardados nesta sessão (medidas atualizadas).
  const foods = useMemo(() => new Map([...extraFoods, ...fetched.map]), [extraFoods, fetched.map]);
  const rememberFoods = useCallback((list: Food[]) => {
    setExtraFoods((prev) => {
      const next = new Map(prev);
      for (const f of list) next.set(f.id, f);
      return next;
    });
  }, []);

  const nutritionistName = viewer.data?.nutritionist?.name ?? "";
  const isDraft = plan.status === "rascunho";
  const locked = draft.state === "conflito" || draft.state === "sessao";
  const editable = isDraft && !locked;
  /** Edição do plano que está no ar: publicar substitui essa versão. */
  const isEdit = isDraft && server.origin?.isEdit === true;
  const recent = (recentQuery.data ?? []).filter((f) => f.status === "ativo");
  const days = resolveDays(foods, plan);
  // A dieta escolhida pode ter saído do plano: vale a primeira.
  const day = days.find((d) => d.id === selectedDayId) ?? days[0];
  const resolved = day.plan;
  const dietName = plan.days ? day.name : null;
  const average = plan.days ? weekAverage(days) : null;
  const patientGoal = patient ? currentGoal(patient) : null;
  const goalStatus = planGoalStatus(plan, patientGoal);
  const goalChanged =
    editable &&
    !goalKept &&
    patientGoal !== null &&
    plan.goal !== null &&
    plan.goal.inheritedFromGoalId !== patientGoal.id &&
    (goalStatus === "desatualizada" || goalStatus === "propria");
  // Rascunho sem meta, com o paciente já tendo meta: conta como desatualizado.
  const goalMissing = editable && !goalKept && patientGoal !== null && plan.goal === null;

  /** Textos do publicado que mudaram depois deste rascunho e que ele não tem. */
  const newerTexts = isDraft ? (server.origin?.newerTexts ?? []).filter((t) => t.text !== (plan[t.field] ?? "") && t.text !== usedTexts[t.field]) : [];

  const { edit, flush, adopt } = draft;

  /** Remove e oferece "Desfazer": volta as refeições e dietas de antes da remoção. */
  function remove(recipe: (p: Plan) => Plan, message: string) {
    let before = null as Plan | null;
    edit((p) => {
      before = p;
      return recipe(p);
    });
    const { meals, days: daysBefore } = before ?? {};
    if (!meals) return;
    const undo = (p: Plan): Plan => withContent(p, { meals, days: daysBefore, generalNotes: p.generalNotes, supplements: p.supplements });
    toast(message, "info", { label: "Desfazer", onAction: () => edit(undo) });
  }

  /** Recarrega do servidor e passa a valer essa versão. */
  async function reloadAndAdopt() {
    const fresh = await reload();
    if (fresh) adopt(fresh);
  }

  /** Grava o pendente antes de uma operação no servidor; avisa se não deu. */
  async function flushFirst(): Promise<boolean> {
    if (await flush()) return true;
    // Conflito e sessão expirada já aparecem no topo da página.
    if (draft.state !== "conflito" && draft.state !== "sessao") toast(UNSAVED, "info");
    return false;
  }

  async function goalChange(run: (revision: number) => Promise<unknown>): Promise<boolean> {
    if (!(await flushFirst())) return false;
    try {
      await run(draft.revision());
    } catch (e) {
      if (isConflict(e)) await reloadAndAdopt();
      toast(errorMessage(e, SAVE_ERROR), "info");
      return false;
    }
    await reloadAndAdopt();
    return true;
  }

  const ctx: BuilderCtx = {
    planId,
    readOnly: !editable,
    dayId: day.id,
    selectDay: setSelectedDayId,
    foods,
    recent,
    nutritionistName,
    rememberFoods,
    edit,
    remove,
    openMeasure: setMeasure,
    confirm: setConfirmReq,
    saveMealAsTemplate: (mealId) => setTemplate({ mealId }),
    flush: flushFirst,
    measureChange: async (change) => {
      if (!(await flushFirst())) return false;
      await change();
      await reloadAndAdopt();
      return true;
    },
    setGoal: (values: GoalValues | null) => goalChange((revision) => setGoalMutation.mutateAsync({ id: planId, revision, values })),
    syncGoal: () => goalChange((revision) => syncGoalMutation.mutateAsync({ id: planId, revision })),
    publish: async (endsOn): Promise<PublishResult | null> => {
      if (!(await flushFirst())) return null;
      try {
        const result = await publishMutation.mutateAsync({ id: planId, revision: draft.revision(), endsOn });
        if (result.ok) await reloadAndAdopt();
        return result;
      } catch (e) {
        if (isConflict(e)) await reloadAndAdopt();
        toast(errorMessage(e, "Não foi possível publicar. Tente de novo."), "info");
        return null;
      }
    },
  };

  function addMeal() {
    let created = "";
    edit((p) => {
      const r = addBlankMeal(p, day.id);
      created = r.mealId;
      return r.plan;
    });
    scrollToMeal(created, true);
  }

  function createDraft(goal: "paciente" | "plano") {
    if (createDraftFrom.isPending) return;
    createDraftFrom.mutate(
      { planId, goal },
      { onSuccess: ({ id }) => router.push(`/planos/${id}`), onError: () => toast(SAVE_ERROR, "info") },
    );
  }

  function startEdit() {
    if (editPlan.isPending) return;
    editPlan.mutate(
      { planId },
      {
        onSuccess: ({ id, resumed }) => {
          if (resumed) toast("Você já tinha uma edição aberta. Continue de onde parou.", "info");
          router.push(`/planos/${id}`);
        },
        onError: (e) => toast(errorMessage(e, SAVE_ERROR), "info"),
      },
    );
  }

  function startDraft() {
    const choice = draftGoalChoice(plan.goal, patientGoal);
    if (choice === "perguntar") setDraftGoalOpen(true);
    else createDraft(choice);
  }

  if (fetched.isPending && fetched.map.size === 0 && extraFoods.size === 0) return <PageSkeleton />;
  // Sem os alimentos, os itens apareceriam como removidos e os totais sairiam parciais.
  const foodsFailed = fetched.isError && foodIds.some((id) => !foods.has(id));
  if (foodsFailed && foods.size === 0) {
    return (
      <PageContainer>
        <Card>
          <ErrorState onRetry={() => void fetched.refetch()} />
        </Card>
      </PageContainer>
    );
  }

  const goal = plan.goal;
  const goalLine = goal ? (
    <>
      Meta: {fmtKcal(goal.kcal)}
      {goal.proteinG != null && ` · ${fmtNumber(goal.proteinG)} g de proteína`}
    </>
  ) : (
    <>
      Sem meta definida
      {editable && (
        <>
          {" · "}
          <button type="button" onClick={() => setGoalOpen(true)} className="font-medium text-primary hover:underline">
            Definir meta
          </button>
        </>
      )}
    </>
  );
  const basedOn = isEdit
    ? " · Edição do plano publicado"
    : plan.basedOn
    ? plan.basedOn.kind === "modelo"
      ? ` · Criado a partir do modelo "${plan.basedOn.name}"`
      : ` · Cópia de "${plan.basedOn.name}"`
    : "";
  const saveLine =
    draft.state === "salvo"
      ? ` · Alterações salvas automaticamente às ${fmtTime(draft.savedAt)}`
      : draft.state === "salvando"
        ? " · Salvando…"
        : " · Alterações não salvas";

  const statusBadge = <PlanStatusBadge status={plan.status === "rascunho" ? "rascunho" : plan.status === "arquivado" ? "arquivado" : "publicado"} />;
  const readBadge =
    plan.status === "publicado" ? (
      plan.firstOpenedAt ? (
        <Badge tone="success" icon={Eye}>
          Lido em {fmtDateShort(plan.firstOpenedAt)}, {fmtTime(plan.firstOpenedAt)}
        </Badge>
      ) : (
        <Badge tone="info">Ainda não abriu o plano</Badge>
      )
    ) : null;

  // Versão publicada: link do plano só para acesso ativo; com convite pendente, o link do convite.
  const share = patient && plan.status === "publicado" ? planShare(patient, nutritionistName) : null;
  const shareText = share && (share.kind === "plano" || share.kind === "convite") ? share.text : null;
  const firstName = patient ? firstNameOf(patient.name) : "";
  // Navegação completa: a sessão expirada não deixa nada em cache.
  const signInHref = `/entrar?next=${encodeURIComponent(`/planos/${planId}`)}`;
  const openGoalFromTotals = () => {
    setTotalsOpen(false);
    setGoalOpen(true);
  };
  const openCompositionFromTotals = () => {
    setTotalsOpen(false);
    setCompositionOpen(true);
  };

  return (
    <BuilderContext.Provider value={ctx}>
      <PageContainer full>
        <PageHeader
          breadcrumb={[
            { label: "Pacientes", href: listHref },
            ...(patient ? [{ label: patient.name, href: `/pacientes/${patient.id}` }] : []),
            { label: "Plano" },
          ]}
          title={
            !editable ? (
              plan.title
            ) : (
              <input
                aria-label="Título do plano"
                value={plan.title}
                maxLength={80}
                onChange={(e) => edit((p) => ({ ...p, title: e.target.value }))}
                onBlur={(e) => {
                  if (!e.target.value.trim()) edit((p) => ({ ...p, title: "Novo plano" }));
                }}
                className="-mx-2 w-full min-w-0 rounded-sm border border-transparent bg-transparent px-2 [font:inherit] text-text hover:border-border focus:border-primary sm:min-w-96"
              />
            )
          }
          badges={
            <>
              {statusBadge}
              {readBadge}
            </>
          }
          subtitle={
            <>
              {goalLine}
              {isDraft && saveLine}
              {basedOn}
            </>
          }
          actions={
            <>
              <div className="hidden sm:block">
                <Button variant="ghost" onClick={() => setTemplate({ mealId: null })} disabled={plan.meals.length === 0 || locked}>
                  Salvar como modelo
                </Button>
              </div>
              <Button onClick={() => setPreviewOpen(true)}>Ver como paciente</Button>
              {isDraft && (
                <Button variant="primary" onClick={() => setPublishOpen(true)} disabled={locked}>
                  {isEdit ? "Publicar alterações" : "Publicar"}
                </Button>
              )}
            </>
          }
        />

        {draft.state === "conflito" && (
          <Alert
            tone="warning"
            title="Este rascunho foi alterado em outra aba."
            action={
              <Button size="sm" onClick={() => void reloadAndAdopt()}>
                Recarregar
              </Button>
            }
          >
            As alterações feitas aqui depois disso não foram salvas. Recarregue para continuar com a versão atual.
          </Alert>
        )}

        {draft.state === "sessao" && (
          <Alert
            tone="warning"
            title="Sua sessão expirou"
            action={
              <a href={signInHref} className={buttonClasses("secondary", "sm")}>
                Entrar de novo
              </a>
            }
          >
            As alterações estão guardadas nesta aba. Entre de novo para continuar de onde parou.
          </Alert>
        )}

        {draft.state === "erro" && (
          <Alert
            tone="danger"
            action={
              <Button size="sm" onClick={draft.retry}>
                Tentar de novo
              </Button>
            }
          >
            {draft.errorText ?? SAVE_ERROR} As alterações estão guardadas nesta aba.
          </Alert>
        )}

        {foodsFailed && (
          <Alert
            tone="danger"
            action={
              <Button size="sm" onClick={() => void fetched.refetch()}>
                Tentar de novo
              </Button>
            }
          >
            Não foi possível carregar alguns alimentos. Os totais podem estar incompletos.
          </Alert>
        )}

        {isEdit && (
          <Alert tone="info">
            {firstName || "O paciente"} continua vendo a versão atual até você publicar as alterações.
          </Alert>
        )}

        {!isDraft && (
          <Alert
            tone="info"
            action={
              <>
                {patient?.active && plan.status === "publicado" && (
                  <Button size="sm" variant="primary" onClick={startEdit} disabled={editPlan.isPending || editingText !== null}>
                    Editar plano
                  </Button>
                )}
                {patient?.active && plan.status === "arquivado" && (
                  <Button size="sm" onClick={startDraft} disabled={createDraftFrom.isPending}>
                    Editar e republicar
                  </Button>
                )}
                {plan.status === "publicado" && (
                  <Button size="sm" onClick={() => setEndOpen(true)} disabled={editingText !== null}>
                    Alterar fim
                  </Button>
                )}
                <Link href={`/planos/${plan.id}/pdf`} className={buttonClasses("ghost", "sm")}>
                  <FileText aria-hidden="true" className="size-4" />
                  PDF
                </Link>
                {patient && shareText && (
                  <a href={whatsappUrl(patient.phone, shareText)} target="_blank" rel="noopener noreferrer" className={buttonClasses("ghost", "sm")}>
                    <MessageCircle aria-hidden="true" className="size-4" />
                    {share?.kind === "convite" ? "Convite no WhatsApp" : "WhatsApp"}
                  </a>
                )}
              </>
            }
          >
            {plan.status === "arquivado"
              ? `Versão publicada em ${plan.publishedAt ? fmtDateFull(plan.publishedAt) : "—"} e encerrada em ${plan.archivedAt ? fmtDateFull(plan.archivedAt) : "—"} · somente leitura.`
              : `Versão publicada em ${plan.publishedAt ? fmtDateFull(plan.publishedAt) : "—"}. ${plan.endsOn ? `Vai até ${fmtDateFull(plan.endsOn)}.` : "Sem data de fim."} ${patient?.active ? "Para mudar as refeições, use Editar plano. " : ""}As orientações gerais e a suplementação mudam aqui mesmo, no fim da página.`}
          </Alert>
        )}

        {goalChanged && patientGoal && plan.goal && (
          <Alert
            tone="info"
            action={
              <>
                <Button size="sm" onClick={() => void ctx.syncGoal()} disabled={syncGoalMutation.isPending}>
                  Atualizar para a meta atual
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setGoalKept(true)}>
                  Manter
                </Button>
              </>
            }
          >
            A meta do paciente mudou em {fmtDateShort(patientGoal.createdAt)} ({fmtKcal(patientGoal.kcal)}).{" "}
            {plan.goal.editedInPlan ? "Este rascunho usa uma meta própria." : `Este rascunho usa a meta de ${fmtDateShort(plan.goal.createdAt)}.`}
          </Alert>
        )}

        {goalMissing && patientGoal && (
          <Alert
            tone="info"
            action={
              <>
                <Button size="sm" onClick={() => void ctx.syncGoal()} disabled={syncGoalMutation.isPending}>
                  Usar a meta atual
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setGoalKept(true)}>
                  Manter sem meta
                </Button>
              </>
            }
          >
            Este rascunho foi criado sem meta. A meta de {firstName} é {fmtKcal(patientGoal.kcal)}.
          </Alert>
        )}

        {isDraft && patient && <PatientAbout patient={patient} />}

        {/* Abaixo de 1024px o painel de totais vem depois das refeições, com o resumo fixo no rodapé. */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
            <DietsCard plan={plan} />

            {dietName && <h2 className="type-h4 break-words">Refeições · {dietName}</h2>}

            {editable && resolved.meals.length > 1 && !isSortedByTime(plan, day.id) && (
              <Alert
                tone="info"
                action={
                  <Button size="sm" onClick={() => edit((p) => sortMealsByTime(p, day.id))}>
                    Ordenar refeições por horário
                  </Button>
                }
              >
                As refeições não estão em ordem de horário. O paciente e o PDF mostram em ordem de horário.
              </Alert>
            )}

            {resolved.meals.length === 0 ? (
              <Card>
                {!editable ? (
                  <EmptyState compact title={dietName ? "Dieta sem refeições" : "Plano sem refeições"} />
                ) : (
                  <EmptyState
                    compact
                    title="Comece adicionando uma refeição"
                    description="Use a estrutura padrão (café da manhã, almoço, lanche da tarde e jantar) ou crie uma refeição em branco."
                    actions={
                      <>
                        <Button onClick={() => edit((p) => addStandardMeals(p, day.id))}>Usar estrutura padrão</Button>
                        <Button variant="ghost" onClick={addMeal}>
                          Refeição em branco
                        </Button>
                      </>
                    }
                  />
                )}
              </Card>
            ) : (
              resolved.meals.map((m, i) => <MealCard key={m.meal.id} resolved={m} index={i} count={resolved.meals.length} />)
            )}

            {editable && (
              <Menu
                label="Adicionar refeição"
                text="Adicionar refeição"
                icon={Plus}
                align="start"
                className="self-start"
                items={[
                  { label: "Refeição em branco", onSelect: addMeal },
                  { label: "A partir de um modelo de refeição", onSelect: () => setMealTplOpen(true) },
                ]}
              />
            )}

            {(["supplements", "generalNotes"] as const).map((field) => (
              <PlanTextCard
                key={field}
                field={field}
                plan={plan}
                editable={editable}
                onChange={(text) => edit((p) => ({ ...p, [field]: text }))}
                newerText={newerTexts.find((t) => t.field === field)?.text}
                onUseNewer={(text) => {
                  setUsedTexts((used) => ({ ...used, [field]: text }));
                  edit((p) => ({ ...p, [field]: text }));
                }}
                editingRevision={editingText?.field === field ? editingText.revision : null}
                busy={editingText !== null}
                onEdit={() => setEditingText({ field, revision: draft.revision() })}
                onClose={() => setEditingText(null)}
                onReload={reloadAndAdopt}
              />
            ))}

            {/* Abaixo de 1024px vem logo antes do painel de totais, que nessa largura não repete estes números. */}
            {resolved.meals.length > 0 && <DayTotals resolved={resolved} goal={plan.goal} dietName={dietName} />}

            <p className="type-caption text-text-tertiary">{TACO_CITATION}</p>
          </div>

          <div className="lg:col-start-2 lg:row-start-1 lg:self-start lg:sticky lg:top-24">
            <TotalsPanel
              resolved={resolved}
              goal={plan.goal}
              dietName={dietName}
              average={average}
              readOnly={!editable}
              onGoal={() => setGoalOpen(true)}
              onComposition={() => setCompositionOpen(true)}
            />
          </div>
        </div>

        <TotalsBar resolved={resolved} goal={plan.goal} dietName={dietName} onOpen={() => setTotalsOpen(true)} />
      </PageContainer>

      <Dialog open={totalsOpen} onClose={() => setTotalsOpen(false)} title={totalsTitle(dietName)} placement="bottom">
        <TotalsPanel
          embedded
          resolved={resolved}
          goal={plan.goal}
          dietName={dietName}
          average={average}
          readOnly={!editable}
          onGoal={openGoalFromTotals}
          onComposition={openCompositionFromTotals}
        />
      </Dialog>

      {/* Fica montado depois de publicar (o plano vira somente leitura) para mostrar o passo "Plano publicado". */}
      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        plan={plan}
        patient={patient}
        isEdit={isEdit}
        notices={newerTexts.map((t) => `${PLAN_TEXT_TITLES[t.field]}: o plano publicado tem um texto mais novo. Se você publicar assim, vale o texto deste rascunho.`)}
      />
      <SaveTemplateDialog open={template !== null} onClose={() => setTemplate(null)} plan={plan} patient={patient} mealId={template?.mealId ?? null} />
      <PatientPreviewDialog open={previewOpen} onClose={() => setPreviewOpen(false)} plan={plan} patient={patient} />
      <PlanGoalDialog open={goalOpen} onClose={() => setGoalOpen(false)} plan={plan} patient={patient} readOnly={!editable} />
      <CompositionDialog open={compositionOpen} onClose={() => setCompositionOpen(false)} resolved={resolved} dietName={dietName} />
      <PlanEndDialog plan={endOpen ? { id: planId, revision: draft.revision(), endsOn: plan.endsOn } : null} onClose={() => setEndOpen(false)} />
      <MealTemplateDialog
        open={mealTplOpen}
        onClose={() => setMealTplOpen(false)}
        onAdded={(name, mealId) => {
          toast(`Refeição adicionada a partir do modelo "${name}".`);
          scrollToMeal(mealId);
        }}
      />
      <DraftGoalDialog
        open={draftGoalOpen}
        onClose={() => setDraftGoalOpen(false)}
        planGoal={plan.goal}
        patientGoal={patientGoal}
        onConfirm={(g) => {
          setDraftGoalOpen(false);
          createDraft(g);
        }}
      />
      <MeasureDialog request={measure} onClose={() => setMeasure(null)} />
      <Dialog
        open={draft.state === "sessao" && !sessionNoticeClosed}
        onClose={() => setSessionNoticeClosed(true)}
        size="sm"
        title="Sua sessão expirou"
        description="As alterações estão guardadas nesta aba. Entre de novo para continuar de onde parou."
        footer={
          <>
            <Button onClick={() => setSessionNoticeClosed(true)}>Agora não</Button>
            <a href={signInHref} className={buttonClasses("primary")}>
              Entrar de novo
            </a>
          </>
        }
      />
      <ConfirmDialog
        open={confirmReq !== null}
        onClose={() => setConfirmReq(null)}
        title={confirmReq?.title ?? ""}
        description={confirmReq?.description}
        confirmLabel={confirmReq?.confirmLabel ?? ""}
        tone="danger"
        onConfirm={() => confirmReq?.onConfirm()}
      />
    </BuilderContext.Provider>
  );
}
