import { Check, Minus, X } from "lucide-react";
import type { CheckInStatus } from "@/lib/mock/types";
import { Badge } from "../ui/badge";

export const CHECKIN_LABELS: Record<CheckInStatus, string> = {
  segui: "Segui",
  parcial: "Em parte",
  nao: "Não segui",
};

export function CheckInBadge({ status }: { status: CheckInStatus }) {
  if (status === "segui")
    return (
      <Badge tone="success" icon={Check}>
        {CHECKIN_LABELS.segui}
      </Badge>
    );
  if (status === "parcial")
    return (
      <Badge tone="peach" icon={Minus}>
        {CHECKIN_LABELS.parcial}
      </Badge>
    );
  return (
    <Badge tone="neutral" icon={X}>
      {CHECKIN_LABELS.nao}
    </Badge>
  );
}
