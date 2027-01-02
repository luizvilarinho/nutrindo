"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { errorMessage, isConflict } from "@/lib/api/errors";
import { useUpdatePlanNotes } from "@/lib/api/plans";
import { fmtNumber } from "@/lib/format";
import { type Plan, PLAN_LIMITS, type PlanTextField } from "@nutrindo/core";

type Props = {
  field: PlanTextField;
  title: string;
  label: string;
  hint?: string;
  plan: Plan;
  /** Revisão conhecida ao abrir a edição (trava contra outra aba). */
  revision: number;
  onClose: () => void;
  /** Busca a versão atual do servidor. */
  onReload: () => Promise<void>;
};

/** Edição de um texto do plano já publicado, sem nova versão. */
export function PublishedText({ field, title, label, hint, plan, revision, onClose, onReload }: Props) {
  const toast = useToast();
  const updateNotes = useUpdatePlanNotes();
  const [text, setText] = useState(plan[field] ?? "");
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (updateNotes.isPending) return;
    setError(null);
    updateNotes.mutate(
      { id: plan.id, revision, [field]: text },
      {
        onSuccess: () => {
          toast(`${title}: texto atualizado.`);
          onClose();
        },
        onError: (e) => {
          if (isConflict(e)) setConflict(true);
          else setError(errorMessage(e, "Não foi possível salvar. Tente de novo."));
        },
      },
    );
  }

  return (
    <>
      <Field
        label={label}
        hint={
          <span className="flex justify-between gap-4">
            <span>{hint && `${hint} `}A mudança aparece para o paciente na hora, sem publicar de novo.</span>
            <span className="shrink-0 tabular-nums">
              {fmtNumber(text.length)}/{fmtNumber(PLAN_LIMITS[field])}
            </span>
          </span>
        }
      >
        <Textarea autoFocus rows={5} maxLength={PLAN_LIMITS[field]} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      {conflict && (
        <Alert
          tone="warning"
          action={
            <Button size="sm" onClick={() => void onReload().then(onClose)}>
              Recarregar
            </Button>
          }
        >
          Este plano foi alterado em outra aba. Copie seu texto e recarregue.
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex gap-2">
        <Button variant="primary" onClick={save} disabled={conflict || updateNotes.isPending || text === (plan[field] ?? "")}>
          {updateNotes.isPending ? "Salvando…" : "Salvar"}
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </>
  );
}
