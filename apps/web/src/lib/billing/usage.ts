// Ponto único de leitura do número de pacientes que contam para o limite da faixa.
// Hoje lê o store de mentira; ao ligar o backend, troque só o corpo de `usePatientUsage`.
import { useDb } from "@/lib/mock/store";

export type PatientUsage = {
  /** Pacientes que contam para o limite: cadastrados e não desativados, com ou sem convite aceito. */
  count: number;
};

export function usePatientUsage(): PatientUsage {
  const db = useDb();
  return { count: db.patients.filter((p) => p.active).length };
}
