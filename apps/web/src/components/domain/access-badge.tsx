import type { AccessStatus } from "@/lib/mock/selectors";
import { Badge, type BadgeTone } from "../ui/badge";

export const ACCESS_LABELS: Record<AccessStatus, string> = {
  ativo: "Ativo",
  "convite-pendente": "Convite pendente",
  "convite-expirado": "Convite expirado",
  "sem-convite": "Sem convite",
  inativo: "Inativo",
};

const TONES: Record<AccessStatus, BadgeTone> = {
  ativo: "success",
  "convite-pendente": "neutral",
  "convite-expirado": "warning",
  "sem-convite": "neutral",
  inativo: "neutral",
};

/** Situação de acesso do paciente (use `accessStatus(patient)`). */
export function AccessBadge({ status, prefix = "" }: { status: AccessStatus; prefix?: string }) {
  return <Badge tone={TONES[status]}>{prefix ? `${prefix} ${ACCESS_LABELS[status].toLowerCase()}` : ACCESS_LABELS[status]}</Badge>;
}
