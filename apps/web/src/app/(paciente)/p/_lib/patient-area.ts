import { useEffect } from "react";
import { useMarkPlanRead as useMarkPlanReadMutation, usePatientHome } from "@/lib/api/patient-area";

/** Plano vigente, nomes e check-ins de hoje da área do paciente (`patientArea.home`). */
export function usePatientArea() {
  return usePatientHome();
}

/** Registra a primeira leitura da versão publicada (só se ainda não foi lida; a API ignora repetição). */
export function useMarkPlanRead(plan: { id: string; firstOpenedAt: string | null } | null | undefined) {
  const { mutate } = useMarkPlanReadMutation();
  const planId = plan && !plan.firstOpenedAt ? plan.id : undefined;
  useEffect(() => {
    if (planId) mutate({ planId });
  }, [planId, mutate]);
}

const FEMININE = ["ceia", "colação", "merenda", "refeição"];

/** "Como foi o almoço?", "Como foi a ceia?". */
export function mealQuestion(mealName: string): string {
  const name = mealName.trim().toLowerCase();
  const first = name.split(/\s+/)[0] ?? "";
  const article = FEMININE.includes(first) || first.endsWith("a") ? "a" : "o";
  return `Como foi ${article} ${name}?`;
}
