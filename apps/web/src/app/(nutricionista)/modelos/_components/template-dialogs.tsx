"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NewPlanDialog } from "@/components/domain/new-plan-dialog";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { type Food, matchesText, type Template } from "@nutrindo/core";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage, isConflict } from "@/lib/api/errors";
import { useApplyMealTemplate, useDrafts } from "@/lib/api/plans";
import { useDeleteTemplate, useRenameTemplate, useUpdateTemplateDescription } from "@/lib/api/templates";
import { fmtDateShort, fmtKcal, fmtNumber } from "@/lib/format";
import { summarizeTemplate } from "../_lib/template-summary";

const SAVE_ERROR = "Não foi possível salvar. Tente de novo.";

export type TemplateAction = { kind: "usar" | "renomear" | "descricao" | "excluir"; templateId: string };

type Props = {
  action: TemplateAction | null;
  /** O modelo da ação (da lista ou do detalhe). */
  template: Template | undefined;
  /** Alimentos dos modelos, para o resumo de energia. */
  foods: Map<string, Food>;
  onClose: () => void;
  /** Chamado depois de excluir (o detalhe volta para a lista). */
  onDeleted?: () => void;
};

/** Diálogos das ações de um modelo: usar, renomear, editar descrição e excluir. */
export function TemplateDialogs({ action, template, foods, onClose, onDeleted }: Props) {
  const toast = useToast();
  const rename = useRenameTemplate();
  const describe = useUpdateTemplateDescription();
  const remove = useDeleteTemplate();
  if (!action || !template || template.id !== action.templateId) return null;

  if (action.kind === "usar") {
    return template.kind === "plano" ? (
      <NewPlanDialog open onClose={onClose} templateId={template.id} />
    ) : (
      <AddMealDialog template={template} foods={foods} onClose={onClose} />
    );
  }
  if (action.kind === "renomear") {
    return (
      <TextDialog
        title="Renomear modelo"
        label="Nome do modelo"
        initial={template.name}
        maxLength={80}
        requiredMessage="Informe o nome do modelo"
        onClose={onClose}
        saving={rename.isPending}
        onSave={(v) =>
          rename.mutateAsync({ id: template.id, name: v }).then(
            () => toast("Modelo renomeado."),
            (e: unknown) => {
              toast(errorMessage(e, SAVE_ERROR), "info");
              throw e;
            },
          )
        }
      />
    );
  }
  if (action.kind === "descricao") {
    return (
      <TextDialog
        title="Descrição do modelo"
        label="Descrição"
        hint="Diga o que o nome não diz, como: sem lactose, 5 refeições, para quem treina de manhã."
        initial={template.description}
        maxLength={140}
        onClose={onClose}
        saving={describe.isPending}
        onSave={(v) =>
          describe.mutateAsync({ id: template.id, description: v }).then(
            () => toast("Descrição salva."),
            (e: unknown) => {
              toast(errorMessage(e, SAVE_ERROR), "info");
              throw e;
            },
          )
        }
      />
    );
  }
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Excluir modelo"
      description={`Excluir o modelo "${template.name}"? Os planos criados a partir dele não mudam.`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(
                { id: template.id },
                {
                  onSuccess: () => {
                    onClose();
                    onDeleted?.();
                    toast(`Modelo "${template.name}" excluído.`);
                  },
                  onError: () => toast(SAVE_ERROR, "info"),
                },
              )
            }
          >
            Excluir modelo
          </Button>
        </>
      }
    />
  );
}

type TextDialogProps = {
  title: string;
  label: string;
  hint?: string;
  initial: string;
  maxLength: number;
  /** Com mensagem, o campo é obrigatório. */
  requiredMessage?: string;
  saving: boolean;
  /** Rejeita se não salvou (o diálogo fica aberto). */
  onSave: (value: string) => Promise<unknown>;
  onClose: () => void;
};

function TextDialog({ title, label, hint, initial, maxLength, requiredMessage, saving, onSave, onClose }: TextDialogProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (saving) return;
    if (requiredMessage && value.trim() === "") {
      setError(requiredMessage);
      return;
    }
    onSave(value).then(onClose, () => undefined);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={title}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="template-text-form" disabled={saving}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        id="template-text-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label={label} required={Boolean(requiredMessage)} error={error} hint={hint ?? `Até ${maxLength} caracteres.`}>
          <Input
            autoFocus
            value={value}
            maxLength={maxLength}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/** "Adicionar refeição a um rascunho": a refeição-modelo entra no fim do plano escolhido. */
function AddMealDialog({ template, foods, onClose }: { template: Template; foods: Map<string, Food>; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [planId, setPlanId] = useState<string | null>(null);
  /** Dieta que recebe a refeição, nos rascunhos com mais de uma. */
  const [dayId, setDayId] = useState("");
  const [query, setQuery] = useState("");
  const draftsQuery = useDrafts();
  const apply = useApplyMealTemplate();

  const summary = summarizeTemplate(foods, template);
  const drafts = (draftsQuery.data ?? []).filter((d) => d.patient.active);
  const shown = drafts.filter((d) => matchesText(d.patient.name, query));
  const chosenDays = drafts.find((d) => d.id === planId)?.days;

  function add() {
    const draft = drafts.find((d) => d.id === planId);
    if (!draft || apply.isPending) return;
    apply.mutate(
      { id: draft.id, revision: draft.revision, templateId: template.id, dayId: draft.days ? dayId : undefined },
      {
        onSuccess: () => {
          router.push(`/planos/${draft.id}`);
          onClose();
          toast("Refeição adicionada ao rascunho.");
        },
        onError: (e) => {
          // Rascunho mudou desde a lista: a lista é atualizada e a pessoa tenta de novo.
          if (isConflict(e)) void draftsQuery.refetch();
          toast(isConflict(e) ? "O rascunho mudou. Tente de novo." : SAVE_ERROR, "info");
        },
      },
    );
  }

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title={`Adicionar "${template.name}" a um rascunho`}
        description={`${summary.partial ? `${fmtKcal(summary.kcal)} (parcial)` : fmtKcal(summary.kcal)} · ${summary.itemCount} ${summary.itemCount === 1 ? "alimento" : "alimentos"}`}
        footer={
          draftsQuery.isPending ? (
            <Button onClick={onClose}>Cancelar</Button>
          ) : drafts.length ? (
            <>
              <Button onClick={onClose}>Cancelar</Button>
              <Button variant="primary" disabled={!planId || (chosenDays && !dayId) || apply.isPending} onClick={add}>
                Adicionar
              </Button>
            </>
          ) : (
            <>
              <Button onClick={onClose}>Fechar</Button>
              <Link href="/pacientes" className={buttonClasses("primary")}>
                Ir para Pacientes
              </Link>
            </>
          )
        }
      >
        {draftsQuery.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <span className="sr-only">Carregando</span>
            <Skeleton className="h-12 rounded-sm" />
            <Skeleton className="h-12 rounded-sm" />
          </div>
        ) : draftsQuery.isError ? (
          <p role="alert" className="type-body text-text-secondary">
            Não foi possível carregar os rascunhos.{" "}
            <Button variant="ghost" size="sm" onClick={() => draftsQuery.refetch()}>
              Tentar de novo
            </Button>
          </p>
        ) : drafts.length === 0 ? (
          <p className="type-body text-text-secondary">
            Nenhum rascunho aberto. Refeições-modelo entram em planos em rascunho: crie um plano para o paciente e, no construtor, use
            Adicionar refeição, A partir de um modelo de refeição.
          </p>
        ) : (
          <>
            <p className="type-body-sm text-text-secondary">
              A refeição entra no fim da lista, com o horário do modelo. Nada do que já existe é substituído.
            </p>
            {drafts.length > 8 && (
              <Field label="Buscar paciente">
                <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
              </Field>
            )}
            <div className="flex flex-col gap-2" role="group" aria-label="Rascunhos">
              {shown.map((plan) => {
                const selected = plan.id === planId;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setPlanId(plan.id);
                      setDayId("");
                    }}
                    className={cn(
                      "flex min-h-12 w-full flex-col items-start rounded-sm border px-4 py-2 text-left transition-colors duration-150 ease-out",
                      selected ? "border-primary bg-primary-subtle" : "border-border bg-surface hover:bg-surface-muted",
                    )}
                  >
                    <span className="type-body font-medium text-text">{plan.patient.name}</span>
                    <span className="type-body-sm text-text-secondary">
                      {plan.title} · editado em <span className="tabular-nums">{fmtDateShort(plan.updatedAt)}</span> ·{" "}
                      <span className="tabular-nums">{fmtNumber(plan.mealCount)}</span>{" "}
                      {plan.mealCount === 1 ? "refeição" : "refeições"}
                    </span>
                  </button>
                );
              })}
              {shown.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum rascunho para &quot;{query}&quot;.</p>}
            </div>
            {chosenDays && (
              <Field label="Em qual dieta?" required>
                <Select value={dayId} onChange={(e) => setDayId(e.target.value)}>
                  <option value="">Escolha a dieta</option>
                  {chosenDays.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </>
        )}
      </Dialog>
    </>
  );
}
