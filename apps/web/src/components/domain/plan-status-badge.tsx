import { Archive, CircleCheck, Eye, PencilLine } from "lucide-react";
import type { PlanListStatus } from "@/lib/mock/selectors";
import { Badge } from "../ui/badge";

export function PlanStatusBadge({ status }: { status: PlanListStatus | "arquivado" }) {
  switch (status) {
    case "publicado":
      return (
        <Badge tone="success" icon={CircleCheck}>
          Publicado
        </Badge>
      );
    case "rascunho":
      return (
        <Badge tone="neutral" icon={PencilLine}>
          Rascunho
        </Badge>
      );
    case "nao-lido":
      return (
        <Badge tone="info" icon={Eye}>
          Não lido
        </Badge>
      );
    case "arquivado":
      return (
        <Badge tone="neutral" icon={Archive}>
          Substituído
        </Badge>
      );
    default:
      return <Badge tone="peach">Sem plano</Badge>;
  }
}
