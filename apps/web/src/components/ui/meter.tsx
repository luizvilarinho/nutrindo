import { cn } from "@/lib/cn";

type Props = {
  value: number;
  max: number;
  /** Posição do marcador da meta (mesma escala de `value`). */
  goal?: number | null;
  /** Classe de cor do preenchimento, ex.: "bg-protein". */
  colorClass?: string;
  /** Texto para leitores de tela, ex.: "Proteína: 119,6 de 120 g". */
  label: string;
  className?: string;
};

/** Barra fina de progresso com marcador opcional da meta (DESIGN 7.2). */
export function Meter({ value, max, goal, colorClass = "bg-primary", label, className }: Props) {
  const pct = (n: number) => `${Math.max(0, Math.min(100, max > 0 ? (n / max) * 100 : 0))}%`;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className={cn("relative h-2 rounded-full bg-neutral-100", className)}
    >
      <div className={cn("absolute inset-y-0 left-0 rounded-full", colorClass)} style={{ width: pct(value) }} />
      {goal != null && (
        <div aria-hidden="true" className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-sm bg-neutral-800" style={{ left: pct(goal) }} />
      )}
    </div>
  );
}
