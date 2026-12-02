// O que enviar ao paciente depois de publicar, conforme o acesso dele.
import { accessStatus, type Patient } from "@nutrindo/core";
import { inviteShareText, planShareText } from "@/lib/whatsapp";

/**
 * `plano`: acesso ativo, manda o link do plano. `convite`: convite pendente, manda o link do convite.
 * `gerar-convite`: sem convite válido (nenhum, revogado ou expirado). `inativo`: paciente inativo.
 */
export type PlanShare =
  | { kind: "plano" | "convite"; text: string; link: string }
  | { kind: "gerar-convite"; expired: boolean }
  | { kind: "inativo" };

export function planShare(patient: Patient, nutritionistName: string): PlanShare {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const status = accessStatus(patient);
  if (status === "ativo") return { kind: "plano", text: planShareText(patient, nutritionistName), link: `${origin}/p/plano` };
  if (status === "inativo") return { kind: "inativo" };
  if (status === "convite-pendente" && patient.invite) {
    const token = patient.invite.token;
    return { kind: "convite", text: inviteShareText(patient, nutritionistName, token), link: `${origin}/convite/${token}` };
  }
  return { kind: "gerar-convite", expired: status === "convite-expirado" };
}
