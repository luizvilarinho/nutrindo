"use client";

import { X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  /** `bottom`: painel inferior no celular; centralizado a partir de 640px. */
  placement?: "center" | "bottom";
};

const SIZES = { sm: "sm:max-w-[400px]", md: "sm:max-w-[560px]", lg: "sm:max-w-[800px]" };

const TEXT_FIELD =
  'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])';

/**
 * O `autoFocus` do React roda antes do `showModal()` (o diálogo ainda está fechado) e se perde.
 * Depois de abrir, foca o campo marcado com `data-autofocus` ou o primeiro campo de texto.
 */
function focusFirstField(el: HTMLDialogElement) {
  const target = el.querySelector<HTMLElement>("[data-autofocus]") ?? el.querySelector<HTMLElement>(TEXT_FIELD);
  target?.focus();
}

/**
 * Diálogo modal com `<dialog>` nativo (`showModal`): prende o foco, fecha no Esc e no clique fora.
 * Fecha sozinho quando a página sai de cena (navegação com estado preservado).
 */
export function Dialog({ open, onClose, title, description, children, footer, size = "md", placement = "center" }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const openRef = useRef(open);
  const onCloseRef = useRef(onClose);
  const activeRef = useRef(false);
  /** Havia uma ajuda (popover) aberta quando o clique começou: ele fecha só a ajuda. */
  const tipOpenRef = useRef(false);

  useLayoutEffect(() => {
    openRef.current = open;
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      focusFirstField(el);
    }
    if (!open && el.open) el.close();
  }, [open]);

  // Ao esconder a página (Activity) ou desmontar: fecha o modal na hora e avisa o pai.
  // O aviso vai num microtask para não disparar na montagem dupla do StrictMode.
  useLayoutEffect(() => {
    const el = ref.current;
    activeRef.current = true;
    if (el && openRef.current && !el.open) {
      el.showModal();
      focusFirstField(el);
    }
    return () => {
      activeRef.current = false;
      if (el?.open) el.close();
      queueMicrotask(() => {
        if (!activeRef.current && openRef.current) onCloseRef.current();
      });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        tipOpenRef.current = typeof e.currentTarget.showPopover === "function" && e.currentTarget.querySelector("[popover=auto]:popover-open") !== null;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !tipOpenRef.current) onClose();
      }}
      className={cn(
        "m-auto max-h-none w-[calc(100%-32px)] max-w-none bg-transparent p-0 text-text",
        placement === "bottom" && "mb-0 w-full sm:mb-auto sm:w-[calc(100%-32px)]",
        SIZES[size],
      )}
    >
      {open && (
        <div
          className={cn(
            "flex max-h-[calc(100dvh-32px)] flex-col rounded-md border border-border bg-surface shadow-lg",
            placement === "bottom" && "max-h-[calc(100dvh-64px)] rounded-b-none sm:max-h-[calc(100dvh-32px)] sm:rounded-b-md",
          )}
        >
          <div className="flex items-start justify-between gap-4 px-4 pt-4 sm:px-6 sm:pt-6">
            <div className="flex min-w-0 flex-col gap-2">
              <h2 id={titleId} className="type-h4">
                {title}
              </h2>
              {description && (
                <p id={descId} className="type-body-sm text-text-secondary">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="-mt-2 -mr-2 grid size-12 shrink-0 place-items-center rounded-sm text-text-secondary hover:bg-surface-muted sm:size-10"
            >
              <X aria-hidden="true" className="size-6" strokeWidth={1.5} />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
          {footer && (
            <div className="flex flex-col-reverse gap-2 border-t border-border px-4 py-4 sm:flex-row sm:justify-end sm:px-6 [&>*]:w-full sm:[&>*]:w-auto">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
