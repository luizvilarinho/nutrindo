// Ponto único de leitura do número de pacientes que contam para o limite da faixa.
import { usePatientCount } from "@/lib/api/patients";

export type PatientUsage = {
  /** Pacientes que contam para o limite: cadastrados e não desativados, com ou sem convite aceito. */
  count: number;
  /** true enquanto a contagem ainda não chegou da API (não bloqueie nada nesse intervalo). */
  isPending: boolean;
};

export function usePatientUsage(): PatientUsage {
  const { active, loaded } = usePatientCount();
  return { count: active, isPending: !loaded };
}
