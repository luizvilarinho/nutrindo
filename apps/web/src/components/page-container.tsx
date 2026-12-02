import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Área de conteúdo da página do painel: margens por breakpoint e largura máxima de 1344px. */
export function PageContainer({ full = false, className, children }: { full?: boolean; className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-col gap-6 px-4 py-4 sm:px-6 sm:py-6 lg:gap-8 lg:px-8 lg:py-8",
        !full && "max-w-[1344px]",
        className,
      )}
    >
      {children}
    </div>
  );
}
