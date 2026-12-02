import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = {
  title: ReactNode;
  description?: ReactNode;
  /** Até duas ações (botões ou links). */
  actions?: ReactNode;
  /** Versão menor, para dentro de cards. */
  compact?: boolean;
  className?: string;
};

/** Ilustração em traço com o símbolo do logo (pêssego com coração), pêssego e musgo. */
function Illustration({ compact }: { compact: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 96"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={compact ? "size-16" : "size-24"}
    >
      <circle cx="48" cy="48" r="44" className="fill-peach-50" />
      <g className="stroke-green-500" strokeWidth="2.5">
        <path d="M48 30c-6-6.4-16-8-23.2-2.4C16.8 34 16 46.8 20.8 58c5.2 12 16 20 27.2 20s22-8 27.2-20c4.8-11.2 4-24-4-30.4C64 22 54 23.6 48 30z" />
        <path d="M48 30c0-7.2 3.2-12.8 9.6-16" />
      </g>
      <path
        d="M48 64l-9.2-8.8a5.6 5.6 0 0 1 8-8l1.2 1.2 1.2-1.2a5.6 5.6 0 0 1 8 8z"
        className="stroke-peach-600"
        strokeWidth="2.5"
      />
    </svg>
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
