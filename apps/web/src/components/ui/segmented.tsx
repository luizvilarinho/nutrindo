import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  count?: number;
  /** Opção indisponível; `reason` explica o motivo (aparece como dica e é lido pelo leitor de tela). */
  disabled?: boolean;
  reason?: string;
};

type Props<T extends string> = {
  /** Nome do grupo para leitores de tela. */
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Ocupa a largura toda (botões divididos igualmente). */
  full?: boolean;
  className?: string;
};

/** Alternância exclusiva com botões `aria-pressed`. */
export function Segmented<T extends string>({ label, options, value, onChange, full = false, className }: Props<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "overflow-hidden rounded-sm border border-border-strong bg-surface",
        full ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={o.disabled}
            title={o.disabled ? o.reason : undefined}
            aria-label={o.disabled && o.reason ? `${o.label} (indisponível: ${o.reason})` : undefined}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-12 items-center justify-center gap-2 px-4 type-button whitespace-nowrap transition-colors duration-150 ease-out sm:h-10",
              i > 0 && "border-l border-border",
              full && "flex-1",
              on
                ? "bg-primary-subtle text-green-800"
                : "text-text-secondary enabled:hover:bg-surface-muted enabled:hover:text-text disabled:cursor-not-allowed disabled:text-text-tertiary disabled:opacity-60",
            )}
          >
            {o.label}
            {o.count !== undefined && <span className="tabular-nums text-text-tertiary">{fmtNumber(o.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}
