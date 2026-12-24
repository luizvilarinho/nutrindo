"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { errorMessage, isConflict } from "@/lib/api/errors";
import { useInvalidatePlans, useSetPlanEnd } from "@/lib/api/plans";
import { isPlanEndReady, PlanEndField } from "./plan-end-field";

type Props = {
  /** Plano publicado; null = fechado. */
  plan: { id: string; revision: number; endsOn: string | null } | null;
  onClose: () => void;
};

export function PlanEndDialog({ plan, onClose }: Props) {
  return plan ? <PlanEndFlow key={plan.id} plan={plan} onClose={onClose} /> : null;
}

/** Muda o fim do plano publicado, sem publicar de novo. */
function PlanEndFlow({ plan, onClose }: { plan: NonNullable<Props["plan"]>; onClose: () => void }) {
  const toast = useToast();
  const setEnd = useSetPlanEnd();
  const reload = useInvalidatePlans();
  // Revisão de quando o diálogo abriu: a tela pode buscar o plano de novo com ele aberto.
  const [revision] = useState(plan.revision);
  const [endsOn, setEndsOn] = useState(plan.endsOn);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (setEnd.isPending) return;
    setError(null);
    setEnd.mutate(
      { id: plan.id, revision, endsOn },
      {
        onSuccess: () => {
          toast("Data de fim atualizada.");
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
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Fim do plano"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save} disabled={!isPlanEndReady(endsOn) || conflict || setEnd.isPending}>
            {setEnd.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </>
      }
    >
      <PlanEndField value={endsOn} onChange={setEndsOn} />
      {conflict && (
        <Alert
          tone="warning"
          action={
            <Button size="sm" onClick={() => void reload().then(onClose)}>
              Recarregar
            </Button>
          }
        >
          Este plano foi alterado em outra aba.
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
    </Dialog>
  );
}
