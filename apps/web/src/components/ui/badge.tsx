import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "success" | "warning" | "neutral" | "info" | "peach" | "highlight";

const TONES: Record<BadgeTone, string> = {
  success: "bg-success-bg text-green-800",
  warning: "bg-warning-bg text-warning-text",
  neutral: "bg-neutral-100 text-neutral-800",
  info: "bg-info-bg text-info",
  peach: "bg-peach-50 text-peach-700",
  highlight: "bg-lime text-neutral-800",
};

type Props = {
  tone?: BadgeTone;
  icon?: LucideIcon;
  className?: string;
  title?: string;
  children: ReactNode;
};

export function Badge({ tone = "neutral", icon: Icon, className, title, children }: Props) {
  return (
    <span
      title={title}
      className={cn("inline-flex h-6 shrink-0 items-center gap-2 whitespace-nowrap rounded-sm px-2 type-caption", TONES[tone], className)}
    >
      {Icon && <Icon aria-hidden="true" className="size-4" />}
      {children}
    </span>
  );
}
