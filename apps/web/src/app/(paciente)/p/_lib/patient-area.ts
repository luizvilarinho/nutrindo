import { useEffect } from "react";
import { markPlanRead } from "@/lib/mock/actions";
import { getPatient, planSummary } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";

/** Paciente da sessão e o plano publicado vigente. */
export function usePatientArea() {
  const db = useDb();
  const patient = db.session?.role === "paciente" ? getPatient(db, db.session.patientId) : null;
  const current = patient ? planSummary(db, patient.id).current : null;
  return { db, patient, current };
}

/** Registra a primeira leitura da versão publicada (a ação ignora se já foi lida). */
export function useMarkPlanRead(planId: string | undefined) {
  useEffect(() => {
    if (planId) markPlanRead(planId);
  }, [planId]);
}

const FEMININE = ["ceia", "colação", "merenda", "refeição"];

/** "Como foi o almoço?", "Como foi a ceia?". */
export function mealQuestion(mealName: string): string {
  const name = mealName.trim().toLowerCase();
  const first = name.split(/\s+/)[0] ?? "";
  const article = FEMININE.includes(first) || first.endsWith("a") ? "a" : "o";
  return `Como foi ${article} ${name}?`;
}
