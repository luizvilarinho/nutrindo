import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { LogoMark } from "../domain/logo";

type Props = {
  title: ReactNode;
  description?: ReactNode;
  /** Até duas ações (botões ou links). */
  actions?: ReactNode;
  /** Versão menor, para dentro de cards. */
  compact?: boolean;
  className?: string;
};

/** Ilustração: a maçã do logo sobre um círculo verde-claro. */
function Illustration({ compact }: { compact: boolean }) {
  return (
    <span aria-hidden="true" className={cn("grid place-items-center rounded-full bg-primary-subtle", compact ? "size-16" : "size-24")}>
      <LogoMark className={compact ? "size-8" : "size-12"} />
    </span>
  );
}

export function EmptyState({ title, description, actions, compact = false, className }: Props) {
  return (
    <div className={cn("flex flex-col items-center gap-4 text-center", compact ? "py-6" : "py-12", className)}>
      <Illustration compact={compact} />
      <div className="flex max-w-[440px] flex-col gap-2">
        <h2 className="font-serif text-2xl font-medium tracking-tight text-text">{title}</h2>
        {description && <p className="type-body text-text-secondary">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  );
}
