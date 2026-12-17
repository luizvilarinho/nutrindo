"use client";

import { Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PlanStatusBadge } from "@/components/domain/plan-status-badge";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { errorMessage, isNotFound } from "@/lib/api/errors";
import { useAddMeasure, useDeleteOwnFood, useFood, useRemoveMeasure, useReviewMeasure } from "@/lib/api/foods";
import { fmtDateFull, fmtGrams, fmtNumber, fmtNutrient } from "@/lib/format";
import {
  type Food,
  type HouseholdMeasure,
  MEASURE_NAME_TAKEN,
  type NutrientKey,
  TACO_CITATION,
  fieldErrors,
  measureNameTaken,
  measureSchema,
  parseDecimal,
} from "@nutrindo/core";
import { FoodSourceBadge } from "./food-source-badge";

const ROWS: { key: NutrientKey; label: string; unit: string; decimals: number }[] = [
  { key: "kcal", label: "Energia", unit: "kcal", decimals: 0 },
  { key: "proteinG", label: "Proteína", unit: "g", decimals: 1 },
  { key: "carbsG", label: "Carboidrato", unit: "g", decimals: 1 },
  { key: "fatG", label: "Gordura", unit: "g", decimals: 1 },
  { key: "fiberG", label: "Fibra", unit: "g", decimals: 1 },
];

const SAVE_ERROR = "Não foi possível salvar. Tente de novo.";

type DialogState =
  | { kind: "excluir" }
  | { kind: "nova-medida" }
  | { kind: "conferir"; measure: HouseholdMeasure }
  | { kind: "remover-medida"; measure: HouseholdMeasure };

/** Detalhe do alimento: nutrientes por 100 g, medidas caseiras e uso em planos. */
export function FoodDetail({ foodId }: { foodId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const query = useFood(foodId);
  const deleteFood = useDeleteOwnFood();
  const removeMeasure = useRemoveMeasure();

  if (isNotFound(query.error)) {
    return (
      <PageContainer>
        <NotFoundState title="Alimento não encontrado" description="Ele pode ter sido excluído." backHref="/alimentos" backLabel="Voltar para Alimentos" />
      </PageContainer>
    );
  }
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) {
    return (
      <PageContainer>
        <Card>
          <ErrorState onRetry={() => query.refetch()} />
        </Card>
      </PageContainer>
    );
  }

  const { food, usage } = query.data;
  const own = food.source === "proprio";
  const usedIn = usage.plans;
  const ref = food.referenceGrams;
  const showRef = own && ref != null && ref !== 100;
  const close = () => setDialog(null);

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: "Alimentos", href: "/alimentos" }, { label: food.name }]}
        title={food.name}
        badges={
          <>
            <FoodSourceBadge source={food.source} />
            <span className="type-body-sm text-text-secondary">{food.group ?? "Sem grupo"}</span>
          </>
        }
        subtitle={
          <>
            {own ? (
              <>Criado por você{food.createdAt ? <> em <span className="tabular-nums">{fmtDateFull(food.createdAt)}</span></> : null}</>
            ) : (
              <>
                Código TACO <span className="tabular-nums">{food.tacoCode}</span>
              </>
            )}
            {" · "}
            {usedIn.length === 0 ? "Não usado em planos" : `Usado em ${fmtNumber(usedIn.length)} ${usedIn.length === 1 ? "plano" : "planos"}`}
          </>
        }
        actions={
          own ? (
            <>
              <Button variant="danger" onClick={() => setDialog({ kind: "excluir" })}>
                <Trash2 aria-hidden="true" className="size-4" />
                Excluir
              </Button>
              <Link href={`/alimentos/${food.id}/editar`} className={buttonClasses("primary")}>
                <Pencil aria-hidden="true" className="size-4" />
                Editar
              </Link>
            </>
          ) : undefined
        }
      />

      {food.status === "pendente" && (
        <Alert tone="info" title="Em reavaliação">
          A TACO não informa a energia deste alimento com segurança. Ele não aparece na busca nem pode entrar em planos.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card padding="flush">
          <CardHeader inset title="Nutrientes" description={showRef ? `Por 100 g e na referência de ${fmtGrams(ref)}` : "Por 100 g"} />
          <table className="w-full type-body-sm">
            <thead>
              <tr className="bg-surface-muted text-left text-text-secondary">
                <th scope="col" className="px-4 py-2 font-medium sm:px-6">
                  Nutriente
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium sm:px-6">
                  100 g
                </th>
                {showRef && (
                  <th scope="col" className="px-4 py-2 text-right font-medium sm:px-6">
                    <span className="tabular-nums">{fmtGrams(ref)}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const v = food.per100g[r.key];
                return (
                  <tr key={r.key} className="h-12 border-t border-border">
                    <th scope="row" className="px-4 py-2 text-left font-normal text-text sm:px-6">
                      {r.label} <span className="text-text-tertiary">({r.unit})</span>
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums text-text sm:px-6">{fmtNutrient(v, r.decimals)}</td>
                    {showRef && (
                      <td className="px-4 py-2 text-right tabular-nums text-text sm:px-6">
                        {fmtNutrient(v == null ? null : (v * (ref as number)) / 100, r.decimals)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-border px-4 py-4 type-body-sm text-text-tertiary sm:px-6">
            &quot;—&quot; = dado não informado (não é zero).{!own && ` ${TACO_CITATION}`}
          </p>
        </Card>

        <MeasuresCard food={food} onOpen={setDialog} />
      </div>

      {usedIn.length > 0 && (
        <Card padding="flush" aria-labelledby="alimento-usado-em">
          <CardHeader inset id="alimento-usado-em" title="Usado em" description="Planos com este alimento, do mais recente para o mais antigo" />
          <ul className="border-t border-border">
            {usedIn.map((p) => (
              <li key={p.id} className="border-b border-border last:border-b-0">
                <Link
                  href={`/planos/${p.id}`}
                  className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 transition-colors duration-150 ease-out hover:bg-surface-muted sm:px-6"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium text-text">{p.patientName}</span>
                    <span className="truncate type-body-sm text-text-secondary">{p.title}</span>
                  </span>
                  <PlanStatusBadge status={p.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {dialog?.kind === "excluir" && (
        <Dialog
          open
          onClose={close}
          size="sm"
          title="Excluir alimento"
          description={`Excluir "${food.name}" dos seus alimentos?`}
          footer={
            <>
              <Button onClick={close}>Cancelar</Button>
              <Button
                variant="danger"
                disabled={deleteFood.isPending}
                onClick={() =>
                  deleteFood.mutate(
                    { id: food.id },
                    {
                      onSuccess: () => {
                        close();
                        router.push("/alimentos");
                        toast("Alimento excluído.");
                      },
                      onError: () => toast(SAVE_ERROR, "info"),
                    },
                  )
                }
              >
                Excluir alimento
              </Button>
            </>
          }
        >
          {usedIn.length > 0 && (
            <Alert tone="warning" title={`Usado em ${fmtNumber(usedIn.length)} ${usedIn.length === 1 ? "plano" : "planos"}`}>
              Planos publicados guardam os valores da época; nos rascunhos, o item fica sem dados e precisa ser trocado antes de publicar.
            </Alert>
          )}
        </Dialog>
      )}
      {dialog?.kind === "nova-medida" && <NewMeasureDialog food={food} onClose={close} />}
      {dialog?.kind === "conferir" && <ReviewMeasureDialog food={food} measure={dialog.measure} onClose={close} />}
      {dialog?.kind === "remover-medida" && (
        <Dialog
          open
          onClose={close}
          size="sm"
          title="Remover medida"
          description={`Remover "${dialog.measure.label}" de ${food.name}? Itens de rascunho com esta medida passam a mostrar só os gramas.`}
          footer={
            <>
              <Button onClick={close}>Cancelar</Button>
              <Button
                variant="danger"
                disabled={removeMeasure.isPending}
                onClick={() =>
                  removeMeasure.mutate({ id: dialog.measure.id }, { onSuccess: close, onError: () => toast(SAVE_ERROR, "info") })
                }
              >
                Remover medida
              </Button>
            </>
          }
        />
      )}
    </PageContainer>
  );
}

function MeasuresCard({ food, onOpen }: { food: Food; onOpen: (d: DialogState) => void }) {
  return (
    <Card padding="flush">
      <CardHeader
        inset
        title="Medidas caseiras"
        description="Conversão revisável para gramas"
        action={
          <Button variant="ghost" size="sm" onClick={() => onOpen({ kind: "nova-medida" })}>
            <Plus aria-hidden="true" className="size-4" />
            Adicionar
          </Button>
        }
      />
      {food.measures.length === 0 ? (
        <p className="border-t border-border px-4 py-4 type-body-sm text-text-secondary sm:px-6">
          Nenhuma medida caseira. Sem medida, o alimento entra nos planos em gramas.
        </p>
      ) : (
        <ul>
          {food.measures.map((m) => (
            <li key={m.id} className="flex min-h-12 flex-wrap items-center gap-2 border-t border-border px-4 py-2 sm:px-6">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="type-body text-text">
                  1 {m.label} <span className="tabular-nums text-text-secondary">= {fmtGrams(m.grams)}</span>
                </span>
                <span className="type-body-sm text-text-tertiary">
                  {m.plural && m.plural !== m.label ? `Plural: ${m.plural} · ` : ""}
                  {m.source === "pof" ? "Tabela de referência" : "Criada por você"}
                </span>
              </div>
              {!m.reviewed && (
                <Badge tone="warning" icon={TriangleAlert}>
                  conferir
                </Badge>
              )}
              {/* Medida da tabela de referência vale para todas as nutricionistas: só as próprias são alteradas. */}
              {m.source !== "pof" && (
                <>
                  <Button variant={m.reviewed ? "ghost" : "secondary"} size="sm" onClick={() => onOpen({ kind: "conferir", measure: m })}>
                    {m.reviewed ? "Corrigir" : "Conferir"}
                  </Button>
                  <Button
                    variant="icon"
                    size="sm"
                    aria-label={`Remover medida ${m.label}`}
                    onClick={() => onOpen({ kind: "remover-medida", measure: m })}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function NewMeasureDialog({ food, onClose }: { food: Food; onClose: () => void }) {
  const toast = useToast();
  const addMeasure = useAddMeasure();
  const [values, setValues] = useState({ label: "", plural: "", grams: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  function check(v: typeof values) {
    const r = measureSchema.safeParse(v);
    const errs: Record<string, string> = r.success ? {} : fieldErrors(r.error);
    if (!errs.label && measureNameTaken(food, v.label)) errs.label = MEASURE_NAME_TAKEN;
    return { errs, data: r.success && !errs.label ? r.data : null };
  }

  function set(field: keyof typeof values, value: string) {
    const next = { ...values, [field]: value };
    setValues(next);
    if (submitted) setErrors(check(next).errs);
  }

  function save() {
    setSubmitted(true);
    const { errs, data } = check(values);
    setErrors(errs);
    if (!data) {
      document.getElementById(errs.label ? "measure-label" : "measure-grams")?.focus();
      return;
    }
    if (addMeasure.isPending) return;
    addMeasure.mutate(
      { foodId: food.id, ...data },
      {
        onSuccess: () => {
          onClose();
          toast("Medida caseira adicionada.");
        },
        onError: (e) => {
          const msg = errorMessage(e, SAVE_ERROR);
          if (msg === MEASURE_NAME_TAKEN) setErrors({ label: msg });
          else toast(msg, "info");
        },
      },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Nova medida caseira"
      description="Vale para este alimento em todos os seus planos."
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="new-measure-form" disabled={addMeasure.isPending}>
            Salvar medida
          </Button>
        </>
      }
    >
      <form
        id="new-measure-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Nome (singular)" htmlFor="measure-label" required error={errors.label}>
          <Input autoFocus placeholder="fatia média" value={values.label} onChange={(e) => set("label", e.target.value)} />
        </Field>
        <Field label="Plural" htmlFor="measure-plural" hint="Se ficar em branco, usa o singular.">
          <Input placeholder="fatias médias" value={values.plural} onChange={(e) => set("plural", e.target.value)} />
        </Field>
        <Field label="Equivale a (g)" htmlFor="measure-grams" required error={errors.grams}>
          <Input inputMode="decimal" value={values.grams} onChange={(e) => set("grams", e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

function ReviewMeasureDialog({ food, measure, onClose }: { food: Food; measure: HouseholdMeasure; onClose: () => void }) {
  const toast = useToast();
  const review = useReviewMeasure();
  const [grams, setGrams] = useState(String(measure.grams).replace(".", ","));
  const [error, setError] = useState<string | null>(null);

  function save() {
    const n = parseDecimal(grams);
    if (n === null || Number.isNaN(n) || n < 0.1 || n > 5000) {
      setError("Informe quantos gramas tem esta medida.");
      document.getElementById("review-grams")?.focus();
      return;
    }
    if (review.isPending) return;
    review.mutate(
      { id: measure.id, grams: n },
      {
        onSuccess: () => {
          onClose();
          toast(measure.reviewed ? "Medida corrigida." : "Medida conferida.");
        },
        onError: () => toast(SAVE_ERROR, "info"),
      },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={measure.reviewed ? "Corrigir medida" : "Conferir medida"}
      description={`1 ${measure.label} de ${food.name}`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="review-measure-form" disabled={review.isPending}>
            {measure.reviewed ? "Salvar" : "Confirmar conversão"}
          </Button>
        </>
      }
    >
      <form
        id="review-measure-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!measure.reviewed && (
          <p className="type-body-sm text-text-secondary">
            Esta conversão veio de uma tabela de referência e ainda não foi conferida. Confirme ou corrija os gramas.
          </p>
        )}
        <Field label="Equivale a (g)" htmlFor="review-grams" required error={error}>
          <Input
            autoFocus
            inputMode="decimal"
            value={grams}
            onChange={(e) => {
              setGrams(e.target.value);
              if (error) setError(null);
            }}
          />
        </Field>
        <p className="type-body-sm text-text-tertiary">
          Rascunhos com esta medida são recalculados, exceto itens com gramas ajustados à mão. Planos publicados não mudam.
        </p>
      </form>
    </Dialog>
  );
}
