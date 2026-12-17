// Ponto único de leitura do número de pacientes que contam para o limite da faixa.
import { usePatientCount } from "@/lib/api/patients";

export type PatientUsage = {
  /** Pacientes que contam para o limite: cadastrados e não desativados, com ou sem convite aceito. */
  count: number;
  /** true enquanto a contagem ainda não chegou da API (não bloqueie nada nesse intervalo). */
  isPending: boolean;
  /** A contagem falhou (continua `isPending`, para nada ser decidido sobre o 0). */
  isError: boolean;
  refetch: () => void;
};

export function usePatientUsage(): PatientUsage {
  const { active, loaded, isError, refetch } = usePatientCount();
  return { count: active, isPending: !loaded, isError, refetch };
}
