import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | null;
  children: ReactNode;
};

/** Caixa de aceite: linha inteira clicável (48px), caixa de 24px, nunca pré-marcada. */
export function ConsentCheckbox({ id, checked, onChange, error, children }: Props) {
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        className={cn(
          "flex min-h-12 cursor-pointer items-start gap-4 rounded-sm border bg-surface p-4 type-body text-text transition-colors duration-150 ease-out hover:bg-surface-muted",
          error ? "border-danger" : checked ? "border-primary bg-primary-subtle hover:bg-primary-subtle" : "border-border-strong",
        )}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="size-6 shrink-0 accent-primary"
        />
        <span className="min-w-0">{children}</span>
      </label>
      {error && (
        <p id={errorId} className="type-body-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
