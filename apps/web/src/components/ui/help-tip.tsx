"use client";

import { CircleQuestionMark } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Distância do ícone e da borda da tela, em px. */
const GAP = 8;
const EDGE = 16;

type Props = {
  /** Assunto da ajuda, para o nome acessível do botão: "Ajuda sobre Cidade". */
  label: string;
  /** Texto curto, sem links nem botões: ele também é lido como descrição do ícone. */
  children: ReactNode;
  className?: string;
};

/**
 * Ícone (?) que abre um texto de ajuda ao clicar. Fecha no Esc, no clique fora ou em outro clique no ícone.
 * Usa o popover nativo, que fica acima de tudo e não é cortado pela rolagem de um Dialog.
 * Em campos de formulário, prefira a prop `help` do Field.
 */
export function HelpTip({ label, children, className }: Props) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const [open, setOpen] = useState(false);

  // Fecha ao esconder a página (estado preservado na navegação).
  useLayoutEffect(() => {
    const tip = tipRef.current;
    return () => {
      // Navegador sem popover não conhece o seletor e daria erro.
      if (tip && typeof tip.hidePopover === "function" && tip.matches(":popover-open")) tip.hidePopover();
    };
  }, []);

  // Acima do ícone e começando nele, para não cobrir o campo; abaixo quando não cabe. Acompanha rolagem e teclado do celular.
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      const tip = tipRef.current;
      if (!trigger || !tip) return;
      const { width, height } = tip.getBoundingClientRect();
      const above = trigger.top - GAP - height;
      const left = trigger.left - EDGE;
      const maxLeft = document.documentElement.clientWidth - EDGE - width;
      tip.style.top = `${above >= EDGE ? above : trigger.bottom + GAP}px`;
      tip.style.left = `${Math.max(EDGE, Math.min(left, maxLeft))}px`;
      tip.style.visibility = "visible";
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={tipId}
        aria-label={`Ajuda sobre ${label}`}
        aria-describedby={tipId}
        className={cn(
          // Área de toque maior que o ícone: 48px no celular, 32px no computador.
          "relative grid size-6 shrink-0 place-items-center rounded-full text-text-secondary hover:text-primary",
          "after:absolute after:-inset-x-3 after:-top-4 after:-bottom-2 sm:after:-inset-1",
          // Sem popover (Safari 16) o ícone não abriria nada.
          "not-supports-[selector(:popover-open)]:hidden",
          open && "text-primary",
          className,
        )}
      >
        <CircleQuestionMark aria-hidden="true" className="size-4" />
      </button>
      <div
        ref={tipRef}
        id={tipId}
        popover="auto"
        onToggle={(e) => {
          const isOpen = e.newState === "open";
          // Escondido até ter posição, para não piscar no canto da tela.
          if (!isOpen) e.currentTarget.style.visibility = "hidden";
          setOpen(isOpen);
        }}
        style={{ visibility: "hidden" }}
        className="fixed inset-auto m-0 w-max max-w-[min(320px,calc(100vw-32px))] rounded-md border border-border bg-surface px-4 py-2 type-body-sm font-normal text-text shadow-md"
      >
        {children}
      </div>
    </>
  );
}
