import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Logo } from "../domain/logo";
import { SkipLink } from "./skip-link";

/**
 * Casca das telas de acesso: logo no topo, cartão central e rodapé discreto.
 * O cartão tem até 440px; `wide` vai até 640px (convite, com termos para ler).
 */
export function AuthShell({ children, width = "default" }: { children: ReactNode; width?: "default" | "wide" }) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:py-16">
      <SkipLink />
      <Link href="/" aria-label="Nutrindo, entrada da demonstração" className="mb-8">
        <Logo />
      </Link>
      <main
        id="conteudo"
        className={cn(
          "flex w-full flex-col gap-6 rounded-md border border-border bg-surface p-4 sm:p-8",
          width === "wide" ? "max-w-[640px]" : "max-w-[440px]",
        )}
      >
        {children}
      </main>
      <p className="mt-8 type-caption text-text-tertiary">Seus dados ficam no Brasil.</p>
    </div>
  );
}
