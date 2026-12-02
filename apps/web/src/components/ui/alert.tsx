import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type AlertTone = "warning" | "info" | "danger" | "success";

const TONES: Record<AlertTone, { box: string; icon: LucideIcon }> = {
  warning: { box: "border-warning bg-warning-bg text-warning-text", icon: TriangleAlert },
  info: { box: "border-info bg-info-bg text-info", icon: Info },
  danger: { box: "border-danger bg-danger-bg text-danger", icon: CircleAlert },
  success: { box: "border-success bg-success-bg text-success", icon: CircleCheck },
};

type Props = {
  tone?: AlertTone;
  title?: ReactNode;
  /** Ações à direita (ou abaixo, no celular). */
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
};

/** Aviso com borda esquerda de 2px na cor do estado. */
export function Alert({ tone = "info", title, action, className, children }: Props) {
  const { box, icon: Icon } = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn("flex flex-col gap-2 rounded-sm border-l-2 px-4 py-2 type-body-sm sm:flex-row sm:items-center", box, className)}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Icon aria-hidden="true" className="mt-1 size-4 shrink-0" />
        <div className="min-w-0">
          {title && <p className="font-semibold">{title}</p>}
          {children}
        </div>
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2 pl-6 sm:pl-0">{action}</div>}
    </div>
  );
}
