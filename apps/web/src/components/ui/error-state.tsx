import { cn } from "@/lib/cn";
import { Button } from "./button";

type Props = {
  onRetry: () => void;
  /** Versão menor, para dentro de cards. */
  compact?: boolean;
  className?: string;
};

/** Falha ao carregar dados: título, orientação e "Tentar de novo". Mesmo molde do EmptyState, sem ilustração. */
export function ErrorState({ onRetry, compact = false, className }: Props) {
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-4 text-center", compact ? "py-6" : "py-12", className)}>
      <div className="flex max-w-[440px] flex-col gap-2">
        <h2 className="font-serif text-2xl font-medium tracking-tight text-text">Não foi possível carregar</h2>
        <p className="type-body text-text-secondary">Confira sua conexão e tente de novo.</p>
      </div>
      <Button variant="secondary" onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}
