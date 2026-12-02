"use client";

import { Eye, FileText, MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DraftGoalDialog, draftGoalChoice } from "@/components/domain/draft-goal-dialog";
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
import { Field, Textarea } from "@/components/ui/input";
import { Menu } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { firstName as firstNameOf, fmtDateFull, fmtDateShort, fmtKcal, fmtNumber, fmtTime } from "@/lib/format";
import { createDraftFromPlan, syncPlanGoal, updatePlanDraft } from "@/lib/mock/actions";
import { TACO_CITATION } from "@/lib/mock/seed/foods";
import { currentGoal, foodsById, getPatient, getPlan, planGoalStatus, resolvePlan } from "@/lib/mock/selectors";
import { getDb, useDb } from "@/lib/mock/store";
import type { Food, Plan } from "@/lib/mock/types";
import { whatsappUrl } from "@/lib/whatsapp";
import { addBlankMeal, addStandardMeals, isSortedByTime, recentFoodIds, sortMealsByTime } from "../_lib/plan-edit";
import { planShare } from "../_lib/share";
import { BuilderContext, type BuilderCtx, type ConfirmRequest, type MeasureRequest } from "./builder-context";
import { CompositionDialog } from "./composition-dialog";
import { DayTotals } from "./day-totals";
import { MealCard } from "./meal-card";
import { MealTemplateDialog } from "./meal-template-dialog";
import { MeasureDialog } from "./measure-dialog";
import { PatientAbout } from "./patient-about";
import { PatientPreviewDialog } from "./patient-preview-dialog";
import { PlanGoalDialog } from "./plan-goal-dialog";
import { PublishDialog } from "./publish-dialog";
import { SaveTemplateDialog } from "./save-template-dialog";
import { TotalsBar } from "./totals-bar";
import { TotalsPanel } from "./totals-panel";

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
  const db = useDb();
  const router = useRouter();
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
  const toast = useToast();
  const [goalKept, setGoalKept] = useState(false);

  const plan = getPlan(db, planId);
  if (!plan) {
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

  const patient = getPatient(db, plan.patientId);
  const readOnly = plan.status !== "rascunho";
  const foods = foodsById(db);
  const recent = recentFoodIds(db.plans)
    .map((id) => foods.get(id))
    .filter((f): f is Food => Boolean(f && f.status === "ativo"));
  const resolved = resolvePlan(db, plan);
  const patientGoal = patient ? currentGoal(patient) : null;
  const goalStatus = planGoalStatus(db, plan);
  const goalChanged =
    !readOnly &&
    !goalKept &&
    patientGoal !== null &&
    plan.goal !== null &&
    plan.goal.inheritedFromGoalId !== patientGoal.id &&
    (goalStatus === "desatualizada" || goalStatus === "propria");
  // Rascunho sem meta, com o paciente já tendo meta: conta como desatualizado.
  const goalMissing = !readOnly && !goalKept && patientGoal !== null && plan.goal === null;

  const edit = (recipe: (p: Plan) => Plan) => updatePlanDraft(planId, recipe);

  /** Remove e oferece "Desfazer": volta as refeições de antes da remoção. */
  function remove(recipe: (p: Plan) => Plan, message: string) {
    const before = getPlan(getDb(), planId)?.meals;
    edit(recipe);
    if (before) toast(message, "info", { label: "Desfazer", onAction: () => edit((p) => ({ ...p, meals: before })) });
  }

  const ctx: BuilderCtx = {
    planId,
    readOnly,
    foods,
    allFoods: db.foods,
    recent,
    edit,
    remove,
    openMeasure: setMeasure,
    confirm: setConfirmReq,
    saveMealAsTemplate: (mealId) => setTemplate({ mealId }),
  };

  function addMeal() {
    let created = "";
    edit((p) => {
      const r = addBlankMeal(p);
      created = r.mealId;
      return r.plan;
    });
    scrollToMeal(created, true);
  }

  function createDraft(goal: "paciente" | "plano") {
    const id = createDraftFromPlan(planId, { goal });
    if (id) router.push(`/planos/${id}`);
  }

  function startDraft() {
    if (!plan) return;
    const choice = draftGoalChoice(plan.goal, patientGoal);
    if (choice === "perguntar") setDraftGoalOpen(true);
    else createDraft(choice);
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
      {!readOnly && (
        <>
          {" · "}
          <button type="button" onClick={() => setGoalOpen(true)} className="font-medium text-primary hover:underline">
            Definir meta
          </button>
        </>
      )}
    </>
  );
  const basedOn = plan.basedOn
    ? plan.basedOn.kind === "modelo"
      ? ` · Criado a partir do modelo "${plan.basedOn.name}"`
      : ` · Duplicado de "${plan.basedOn.name}"`
    : "";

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
  const share = patient && plan.status === "publicado" ? planShare(patient, db.nutritionist.name) : null;
  const shareText = share && (share.kind === "plano" || share.kind === "convite") ? share.text : null;
  const firstName = patient ? firstNameOf(patient.name) : "";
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
            { label: "Pacientes", href: "/pacientes" },
            ...(patient ? [{ label: patient.name, href: `/pacientes/${patient.id}` }] : []),
            { label: "Plano" },
          ]}
          title={
            readOnly ? (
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
              {!readOnly && ` · Alterações salvas automaticamente às ${fmtTime(plan.updatedAt)}`}
              {basedOn}
            </>
          }
          actions={
            <>
              <div className="hidden sm:block">
                <Button variant="ghost" onClick={() => setTemplate({ mealId: null })} disabled={plan.meals.length === 0}>
                  Salvar como modelo
                </Button>
              </div>
              <Button onClick={() => setPreviewOpen(true)}>Ver como paciente</Button>
              {!readOnly && (
                <Button variant="primary" onClick={() => setPublishOpen(true)}>
                  Publicar
                </Button>
              )}
            </>
          }
        />

        {readOnly && (
          <Alert
            tone="info"
            action={
              <>
                {patient?.active && (
                  <Button size="sm" onClick={startDraft}>
                    Criar rascunho a partir desta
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
              ? `Versão publicada em ${plan.publishedAt ? fmtDateFull(plan.publishedAt) : "—"} e substituída em ${plan.archivedAt ? fmtDateFull(plan.archivedAt) : "—"} · somente leitura.`
              : `Versão publicada em ${plan.publishedAt ? fmtDateFull(plan.publishedAt) : "—"} · somente leitura. Para mudar, crie um novo rascunho.`}
          </Alert>
        )}

        {goalChanged && patientGoal && plan.goal && (
          <Alert
            tone="info"
            action={
              <>
                <Button size="sm" onClick={() => syncPlanGoal(planId)}>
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
                <Button size="sm" onClick={() => syncPlanGoal(planId)}>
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

        {!readOnly && patient && <PatientAbout patient={patient} />}

        {/* Abaixo de 1024px o painel de totais vem depois das refeições, com o resumo fixo no rodapé. */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
            {!readOnly && plan.meals.length > 1 && !isSortedByTime(plan) && (
              <Alert
                tone="info"
                action={
                  <Button size="sm" onClick={() => edit(sortMealsByTime)}>
                    Ordenar refeições por horário
                  </Button>
                }
              >
                As refeições não estão em ordem de horário. O paciente e o PDF mostram em ordem de horário.
              </Alert>
            )}

            {resolved.meals.length === 0 ? (
              <Card>
                {readOnly ? (
                  <EmptyState compact title="Plano sem refeições" />
                ) : (
                  <EmptyState
                    compact
                    title="Comece adicionando uma refeição"
                    description="Use a estrutura padrão (café da manhã, almoço, lanche da tarde e jantar) ou crie uma refeição em branco."
                    actions={
                      <>
                        <Button onClick={() => edit(addStandardMeals)}>Usar estrutura padrão</Button>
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

            {!readOnly && (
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

            <Card aria-labelledby="orientacoes-gerais">
              <h2 id="orientacoes-gerais" className="type-h4">
                Orientações gerais
              </h2>
              {readOnly ? (
                plan.generalNotes.trim() ? (
                  <p className="break-words whitespace-pre-line type-body text-text-secondary">{plan.generalNotes}</p>
                ) : (
                  <p className="type-body-sm text-text-tertiary">Sem orientações gerais.</p>
                )
              ) : (
                <Field label="Texto que o paciente vê no plano">
                  <Textarea rows={3} value={plan.generalNotes} onChange={(e) => edit((p) => ({ ...p, generalNotes: e.target.value }))} />
                </Field>
              )}
            </Card>

            {/* Abaixo de 1024px vem logo antes do painel de totais, que nessa largura não repete estes números. */}
            {resolved.meals.length > 0 && <DayTotals resolved={resolved} goal={plan.goal} />}

            <p className="type-caption text-text-tertiary">{TACO_CITATION}</p>
          </div>

          <div className="lg:col-start-2 lg:row-start-1 lg:self-start lg:sticky lg:top-24">
            <TotalsPanel
              resolved={resolved}
              goal={plan.goal}
              readOnly={readOnly}
              onGoal={() => setGoalOpen(true)}
              onComposition={() => setCompositionOpen(true)}
            />
          </div>
        </div>

        <TotalsBar resolved={resolved} goal={plan.goal} onOpen={() => setTotalsOpen(true)} />
      </PageContainer>

      <Dialog open={totalsOpen} onClose={() => setTotalsOpen(false)} title="Totais do dia" placement="bottom">
        <TotalsPanel
          embedded
          resolved={resolved}
          goal={plan.goal}
          readOnly={readOnly}
          onGoal={openGoalFromTotals}
          onComposition={openCompositionFromTotals}
        />
      </Dialog>

      {/* Fica montado depois de publicar (o plano vira somente leitura) para mostrar o passo "Plano publicado". */}
      <PublishDialog open={publishOpen} onClose={() => setPublishOpen(false)} plan={plan} patient={patient} />
      <SaveTemplateDialog open={template !== null} onClose={() => setTemplate(null)} plan={plan} patient={patient} mealId={template?.mealId ?? null} />
      <PatientPreviewDialog open={previewOpen} onClose={() => setPreviewOpen(false)} plan={plan} patient={patient} />
      <PlanGoalDialog open={goalOpen} onClose={() => setGoalOpen(false)} plan={plan} patient={patient} readOnly={readOnly} />
      <CompositionDialog open={compositionOpen} onClose={() => setCompositionOpen(false)} resolved={resolved} />
      <MealTemplateDialog
        open={mealTplOpen}
        onClose={() => setMealTplOpen(false)}
        planId={planId}
        onAdded={(name) => {
          toast(`Refeição adicionada a partir do modelo "${name}".`);
          scrollToMeal(getPlan(getDb(), planId)?.meals.at(-1)?.id);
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
