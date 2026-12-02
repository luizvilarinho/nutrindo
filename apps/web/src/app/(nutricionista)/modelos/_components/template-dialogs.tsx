"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { NewPlanDialog } from "@/components/domain/new-plan-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { matchesText } from "@/lib/food-search";
import { fmtDateShort, fmtKcal, fmtNumber } from "@/lib/format";
import { applyMealTemplateToPlan, deleteTemplate, renameTemplate, updateTemplateDescription } from "@/lib/mock/actions";
import { getPatient } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import { summarizeTemplate } from "../_lib/template-summary";

export type TemplateAction = { kind: "usar" | "renomear" | "descricao" | "excluir"; templateId: string };

type Props = {
  action: TemplateAction | null;
  onClose: () => void;
  /** Chamado depois de excluir (o detalhe volta para a lista). */
  onDeleted?: () => void;
};

/** Diálogos das ações de um modelo: usar, renomear, editar descrição e excluir. */
export function TemplateDialogs({ action, onClose, onDeleted }: Props) {
  const db = useDb();
  const toast = useToast();
  const template = action ? db.templates.find((t) => t.id === action.templateId) : undefined;
  if (!action || !template) return null;

  if (action.kind === "usar") {
    return template.kind === "plano" ? (
      <NewPlanDialog open onClose={onClose} templateId={template.id} />
    ) : (
      <AddMealDialog templateId={template.id} onClose={onClose} />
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
        onSave={(v) => {
          renameTemplate(template.id, v);
          toast("Modelo renomeado.");
        }}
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
        onSave={(v) => {
          updateTemplateDescription(template.id, v);
          toast("Descrição salva.");
        }}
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
            onClick={() => {
              deleteTemplate(template.id);
              onClose();
              onDeleted?.();
              toast(`Modelo "${template.name}" excluído.`);
            }}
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
  onSave: (value: string) => void;
  onClose: () => void;
};

function TextDialog({ title, label, hint, initial, maxLength, requiredMessage, onSave, onClose }: TextDialogProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (requiredMessage && value.trim() === "") {
      setError(requiredMessage);
      return;
    }
    onSave(value);
    onClose();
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
          <Button variant="primary" type="submit" form="template-text-form">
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
function AddMealDialog({ templateId, onClose }: { templateId: string; onClose: () => void }) {
  const db = useDb();
  const router = useRouter();
  const toast = useToast();
  const [planId, setPlanId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [newPlan, setNewPlan] = useState(false);
  const template = db.templates.find((t) => t.id === templateId);
  if (!template) return null;

  const summary = summarizeTemplate(db, template);
  const drafts = db.plans
    .filter((p) => p.status === "rascunho")
    .map((plan) => ({ plan, patient: getPatient(db, plan.patientId) }))
    .filter((d) => d.patient?.active)
    .sort((a, b) => b.plan.updatedAt.localeCompare(a.plan.updatedAt));
  const shown = drafts.filter((d) => matchesText(d.patient?.name ?? "", query));

  function add() {
    if (!planId) return;
    applyMealTemplateToPlan(planId, templateId);
    router.push(`/planos/${planId}`);
    onClose();
    toast("Refeição adicionada ao rascunho.");
  }

  return (
    <>
      {/* O diálogo fica montado (fechado) ao abrir o novo plano: desmontar aberto avisaria o pai e fecharia tudo. */}
      <NewPlanDialog open={newPlan} onClose={onClose} />
      <Dialog
        open={!newPlan}
        onClose={onClose}
        title={`Adicionar "${template.name}" a um rascunho`}
        description={`${summary.partial ? `${fmtKcal(summary.kcal)} (parcial)` : fmtKcal(summary.kcal)} · ${summary.itemCount} ${summary.itemCount === 1 ? "alimento" : "alimentos"}`}
        footer={
          drafts.length ? (
            <>
              <Button onClick={onClose}>Cancelar</Button>
              <Button variant="primary" disabled={!planId} onClick={add}>
                Adicionar
              </Button>
            </>
          ) : (
            <>
              <Button onClick={onClose}>Fechar</Button>
              <Button variant="primary" onClick={() => setNewPlan(true)}>
                Novo plano
              </Button>
            </>
          )
        }
      >
        {drafts.length === 0 ? (
          <p className="type-body text-text-secondary">Nenhum rascunho aberto. Refeições-modelo entram em planos em rascunho.</p>
        ) : (
          <>
            <p className="type-body-sm text-text-secondary">
              A refeição entra no fim do plano, com o horário do modelo. Nada do que já existe é substituído.
            </p>
            {drafts.length > 8 && (
              <Field label="Buscar paciente">
                <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
              </Field>
            )}
            <div className="flex flex-col gap-2" role="group" aria-label="Rascunhos">
              {shown.map(({ plan, patient }) => {
                const selected = plan.id === planId;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPlanId(plan.id)}
                    className={cn(
                      "flex min-h-12 w-full flex-col items-start rounded-sm border px-4 py-2 text-left transition-colors duration-150 ease-out",
                      selected ? "border-primary bg-primary-subtle" : "border-border bg-surface hover:bg-surface-muted",
                    )}
                  >
                    <span className="type-body font-medium text-text">{patient?.name}</span>
                    <span className="type-body-sm text-text-secondary">
                      {plan.title} · editado em <span className="tabular-nums">{fmtDateShort(plan.updatedAt)}</span> ·{" "}
                      <span className="tabular-nums">{fmtNumber(plan.meals.length)}</span>{" "}
                      {plan.meals.length === 1 ? "refeição" : "refeições"}
                    </span>
                  </button>
                );
              })}
              {shown.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum rascunho para &quot;{query}&quot;.</p>}
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
