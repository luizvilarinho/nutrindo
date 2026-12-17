"use client";

import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useSaveAnamnesis } from "@/lib/api/clinical";
import { errorMessage } from "@/lib/api/errors";
import { usePatient } from "@/lib/api/patients";
import { fmtDateFull } from "@/lib/format";
import type { Anamnesis } from "@nutrindo/core";
import { TabSkeleton } from "./tab-skeleton";

type AnamnesisData = Omit<Anamnesis, "updatedAt">;

const FIELDS: { key: keyof AnamnesisData; label: string; hint?: string }[] = [
  { key: "objectives", label: "Objetivos relatados" },
  { key: "routine", label: "Rotina e horários", hint: "Horário de trabalho, refeições fora de casa, sono" },
  { key: "physicalActivity", label: "Atividade física" },
  { key: "preferences", label: "Preferências" },
  { key: "aversions", label: "Aversões" },
  { key: "restrictions", label: "Restrições e alergias", hint: "Se não houver, deixe em branco ou escreva Nenhuma. O construtor de planos destaca este campo." },
  { key: "professionalNotes", label: "Observações profissionais" },
];

/** Limite por campo (o mesmo da API). */
const MAX_CHARS = 5000;

const EMPTY: AnamnesisData = {
  objectives: "",
  routine: "",
  physicalActivity: "",
  preferences: "",
  aversions: "",
  restrictions: "",
  professionalNotes: "",
};

export function AnamnesisTab({ patientId }: { patientId: string }) {
  const query = usePatient(patientId);
  const save = useSaveAnamnesis();
  const [draft, setDraft] = useState<AnamnesisData | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const toast = useToast();
  if (!query.data) return query.isPending ? <TabSkeleton /> : null;
  const { patient } = query.data;
  const anamnesis = patient.anamnesis;

  function startEdit() {
    const { updatedAt: _u, ...data } = anamnesis ?? { ...EMPTY, updatedAt: "" };
    void _u;
    save.reset();
    setDraft(data);
  }

  /** Com alterações, confirma antes de descartar (a anamnese costuma ser texto longo). */
  function cancel() {
    const { updatedAt: _u, ...data } = anamnesis ?? { ...EMPTY, updatedAt: "" };
    void _u;
    if (draft && JSON.stringify(draft) !== JSON.stringify(data)) setDiscardOpen(true);
    else setDraft(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft || save.isPending) return;
    const trimmed = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim()])) as AnamnesisData;
    save.mutate(
      { patientId: patient.id, data: trimmed },
      {
        onSuccess: () => {
          setDraft(null);
          toast("Anamnese salva.");
        },
      },
    );
  }

  const privacy = (
    <Alert tone="info">
      <span className="inline-flex items-center gap-2">
        <Lock aria-hidden="true" className="size-4 shrink-0" />
        Só você vê a anamnese. O paciente não tem acesso.
      </span>
    </Alert>
  );

  if (draft) {
    return (
      <div className="flex flex-col gap-4">
        {privacy}
        <Card as="div">
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <h2 className="type-h4">{anamnesis ? "Editar anamnese" : "Preencher anamnese"}</h2>
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                <Textarea
                  name={f.key}
                  rows={3}
                  maxLength={MAX_CHARS}
                  value={draft[f.key]}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                />
              </Field>
            ))}
            {save.isError && <Alert tone="danger">{errorMessage(save.error, "Não foi possível salvar. Tente de novo.")}</Alert>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={cancel}>
                Cancelar
              </Button>
              <Button variant="primary" type="submit" disabled={save.isPending}>
                {save.isPending ? "Salvando…" : "Salvar anamnese"}
              </Button>
            </div>
          </form>
        </Card>
        <ConfirmDialog
          open={discardOpen}
          onClose={() => setDiscardOpen(false)}
          title="Descartar as alterações da anamnese?"
          description="O que você digitou não será salvo."
          confirmLabel="Descartar"
          tone="danger"
          onConfirm={() => setDraft(null)}
        />
      </div>
    );
  }

  if (!anamnesis) {
    return (
      <div className="flex flex-col gap-4">
        {privacy}
        <Card>
          <EmptyState
            compact
            title="Anamnese ainda não preenchida"
            description="Registre objetivos, rotina, preferências e restrições para montar o plano."
            actions={
              <Button variant="primary" onClick={startEdit}>
                Preencher
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {privacy}
      <Card aria-labelledby="anamnese-titulo">
        <CardHeader
          id="anamnese-titulo"
          title="Anamnese"
          description={`Atualizada em ${fmtDateFull(anamnesis.updatedAt)}`}
          action={
            <Button variant="secondary" onClick={startEdit}>
              Editar
            </Button>
          }
        />
        <dl className="flex flex-col gap-4 sm:grid sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)] sm:gap-x-6">
          {FIELDS.map((f) => (
            <div key={f.key} className="flex flex-col gap-2 border-t border-border pt-4 sm:contents">
              <dt className="type-body-sm text-text-tertiary sm:border-t sm:border-border sm:pt-4">{f.label}</dt>
              <dd className="whitespace-pre-line break-words sm:border-t sm:border-border sm:pt-4">{anamnesis[f.key] || "—"}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
