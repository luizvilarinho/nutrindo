/** "Passo 1 de 3" com barra fina de progresso. */
export function StepIndicator({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="type-caption text-text-secondary tabular-nums">
        Passo {step} de {total}
      </p>
      <div
        role="progressbar"
        aria-label="Progresso do convite"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={step}
        className="h-1 overflow-hidden rounded-full bg-neutral-100"
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out" style={{ width: `${(step / total) * 100}%` }} />
      </div>
    </div>
  );
}
