import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { NUTRIENT_LABELS } from "@/lib/nutrition";

type Macro = "proteinG" | "carbsG" | "fatG";

const TONES: Record<Macro, string> = {
  proteinG: "bg-protein-bg text-protein-text",
  carbsG: "bg-carbs-bg text-carbs-text",
  fatG: "bg-fat-bg text-fat-text",
};

const LETTERS: Record<Macro, string> = { proteinG: "P", carbsG: "C", fatG: "G" };

type Props = {
  macro: Macro;
  /** "sm" (12px) em linhas compactas, "md" (14px) em listas. */
  size?: "sm" | "md";
  /** Começa pela letra ("P 23 g"); o nome completo vai para leitores de tela. */
  letter?: boolean;
  /** Texto da etiqueta; sem ele, o nome do macro ("Proteína"). Com `letter`, vem depois da letra. */
  children?: ReactNode;
  className?: string;
};

/** Etiqueta de proteína, carboidrato ou gordura: fundo e texto na cor do macro (DESIGN 7.1). */
export function MacroLabel({ macro, size = "sm", letter = false, children, className }: Props) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-2 tabular-nums",
        size === "sm" ? "type-caption font-semibold" : "type-body-sm font-medium",
        TONES[macro],
        className,
      )}
    >
      {letter ? (
        <>
          <span aria-hidden="true">{LETTERS[macro]}</span>
          <span className="sr-only">{`${NUTRIENT_LABELS[macro]} `}</span>
          {children}
        </>
      ) : (
        (children ?? NUTRIENT_LABELS[macro])
      )}
    </span>
  );
}
