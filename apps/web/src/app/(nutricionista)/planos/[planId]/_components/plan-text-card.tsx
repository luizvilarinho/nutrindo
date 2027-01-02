"use client";

import { useEffect, useId, useRef } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/input";
import { type Plan, PLAN_LIMITS, type PlanTextField } from "@nutrindo/core";
import { PublishedText } from "./published-text";

export const PLAN_TEXT_TITLES: Record<PlanTextField, string> = { generalNotes: "Orientações gerais", supplements: "Suplementação" };

const TEXTS: Record<PlanTextField, { label: string; empty: string; hint?: string }> = {
  generalNotes: { label: "Orientações que o paciente vê", empty: "Sem orientações gerais." },
  supplements: {
    label: "Suplementação que o paciente vê",
    empty: "Sem suplementação.",
    hint: "Opcional. Ex.: nome, dose e horário. Vale como orientação do plano, não como receita.",
  },
};

type Props = {
  field: PlanTextField;
  plan: Plan;
  /** Rascunho aberto para edição. */
  editable: boolean;
  onChange: (text: string) => void;
  /** Texto atual do plano publicado, quando mudou depois deste rascunho; undefined = nada a avisar. */
  newerText: string | undefined;
  onUseNewer: (text: string) => void;
  /** Edição do publicado: revisão com que foi aberta; null = fechada. */
  editingRevision: number | null;
  /** Outro texto do publicado está em edição. */
  busy: boolean;
  onEdit: () => void;
  onClose: () => void;
  onReload: () => Promise<void>;
};

/** Texto do plano que o paciente vê (orientações gerais ou suplementação): no rascunho, no publicado e só leitura. */
export function PlanTextCard({ field, plan, editable, onChange, newerText, onUseNewer, editingRevision, busy, onEdit, onClose, onReload }: Props) {
  const titleId = useId();
  const title = PLAN_TEXT_TITLES[field];
  const { label, empty, hint } = TEXTS[field];
  const text = plan[field] ?? "";
  const editRef = useRef<HTMLButtonElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const editing = editingRevision !== null;
  const wasEditing = useRef(editing);
  // Ao salvar ou cancelar, o campo some: o foco volta para o botão que o abriu.
  useEffect(() => {
    if (wasEditing.current && !editing) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  return (
    <Card aria-labelledby={titleId}>
      <div className="flex items-center justify-between gap-4">
        <h2 id={titleId} className="type-h4">
          {title}
        </h2>
        {plan.status === "publicado" && editingRevision === null && (
          <Button ref={editRef} size="sm" aria-label={`Editar ${title.toLowerCase()}`} onClick={onEdit} disabled={busy}>
            {text.trim() ? "Editar" : "Adicionar"}
          </Button>
        )}
      </div>
      {editable && newerText !== undefined && (
        <Alert
          tone="warning"
          title="O plano publicado tem um texto mais novo"
          action={
            <Button
              size="sm"
              onClick={() => {
                onUseNewer(newerText);
                textRef.current?.focus();
              }}
            >
              Usar o texto publicado
            </Button>
          }
        >
          {newerText.trim() ? <span className="break-words whitespace-pre-line">“{newerText}”</span> : "Lá, este texto foi apagado."} Se você publicar assim, vale o texto
          deste rascunho.
        </Alert>
      )}
      {plan.status === "publicado" && editingRevision !== null ? (
        <PublishedText field={field} title={title} label={label} hint={hint} plan={plan} revision={editingRevision} onClose={onClose} onReload={onReload} />
      ) : editable ? (
        <Field label={label} hint={hint}>
          <Textarea ref={textRef} rows={3} maxLength={PLAN_LIMITS[field]} value={text} onChange={(e) => onChange(e.target.value)} />
        </Field>
      ) : text.trim() ? (
        <p className="break-words whitespace-pre-line type-body text-text-secondary">{text}</p>
      ) : (
        <p className="type-body-sm text-text-tertiary">{empty}</p>
      )}
    </Card>
  );
}
