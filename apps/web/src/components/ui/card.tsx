import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type CardProps = HTMLAttributes<HTMLElement> & {
  /** `flush`: sem padding interno (listas e tabelas encostadas na borda). */
  padding?: "default" | "flush";
  as?: "section" | "div" | "article";
};

export function Card({ padding = "default", as: Tag = "section", className, ...rest }: CardProps) {
  return (
    <Tag
      className={cn(
        "flex min-w-0 flex-col rounded-md border border-border bg-surface",
        padding === "default" ? "gap-4 p-4 sm:p-6" : "overflow-hidden",
        className,
      )}
      {...rest}
    />
  );
}

type CardHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** Id do título, para `aria-labelledby` no Card. */
  id?: string;
  /** Use dentro de um Card `flush` (aplica o padding). */
  inset?: boolean;
  className?: string;
};

export function CardHeader({ title, description, action, id, inset = false, className }: CardHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between gap-4", inset && "min-h-18 px-4 py-4 sm:px-6", className)}>
      <div className="flex min-w-0 flex-col">
        <h2 id={id} className="type-h4">
          {title}
        </h2>
        {description && <p className="type-body-sm text-text-tertiary">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
