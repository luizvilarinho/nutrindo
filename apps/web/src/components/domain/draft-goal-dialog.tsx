"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { RadioGroup } from "@/components/ui/input";
import { fmtKcal } from "@/lib/format";
import type { PatientGoal, PlanGoal } from "@/lib/mock/types";

/**
 * Meta do rascunho criado a partir de um plano: a do plano quando o paciente não tem meta,
 * `perguntar` quando a do plano difere da atual do paciente, senão a atual do paciente.
 */
export function draftGoalChoice(planGoal: PlanGoal | null, patientGoal: PatientGoal | null): "paciente" | "plano" | "perguntar" {
  if (planGoal && !patientGoal) return "plano";
  if (planGoal && patientGoal && (planGoal.editedInPlan || planGoal.inheritedFromGoalId !== patientGoal.id)) return "perguntar";
  return "paciente";
}

type Props = {
  open: boolean;
  onClose: () => void;
  planGoal: PlanGoal | null;
  patientGoal: PatientGoal | null;
  onConfirm: (goal: "paciente" | "plano") => void;
};

/** "Qual meta usar?" ao criar um rascunho a partir de uma versão com meta diferente da atual. */
export function DraftGoalDialog({ open, onClose, planGoal, patientGoal, onConfirm }: Props) {
  const [choice, setChoice] = useState<"paciente" | "plano">("paciente");
  const close = () => {
    setChoice("paciente");
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      size="sm"
      title="Qual meta usar?"
      description="A meta deste plano é diferente da meta atual do paciente."
      footer={
        <>
          <Button onClick={close}>Cancelar</Button>
          <Button
            variant="primary"
            onClick={() => {
              onConfirm(choice);
              setChoice("paciente");
            }}
          >
            Criar rascunho
          </Button>
        </>
      }
    >
      <RadioGroup
        legend="Meta do novo rascunho"
        name="meta-rascunho"
        value={choice}
        onChange={setChoice}
        options={[
          { value: "paciente", label: `Meta atual do paciente (${fmtKcal(patientGoal?.kcal ?? null)})` },
          { value: "plano", label: `Meta deste plano (${fmtKcal(planGoal?.kcal ?? null)})` },
        ]}
      />
    </Dialog>
  );
}
