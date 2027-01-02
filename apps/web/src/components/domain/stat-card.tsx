import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = {
  label: string;
  value: string;
  caption: ReactNode;
  /** Com endereço, o cartão inteiro vira link. */
  href?: string;
  warn?: boolean;
  title?: string;
  className?: string;
};

/** Indicador: rótulo, número e uma legenda curta. */
export function StatCard({ label, value, caption, href, warn = false, title, className }: Props) {
  const classes = cn(
    "flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-4 sm:p-6",
    href && "transition-colors duration-150 ease-out hover:border-border-strong hover:bg-surface-muted",
    className,
  );
  const content = (
    <>
      <span className="type-body-sm text-text-secondary">{label}</span>
      <span className="type-stat text-text">{value}</span>
      <span className={cn("type-caption", warn ? "text-warning-text" : "text-text-tertiary")}>{caption}</span>
    </>
  );
  if (!href) {
    return (
      <div title={title} className={classes}>
        {content}
      </div>
    );
  }
  return (
    <Link href={href} title={title} className={classes}>
      {content}
    </Link>
  );
}
