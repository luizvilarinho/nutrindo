"use client";

import { CircleCheck, Info, X, type LucideIcon } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ToastTone = "success" | "info";

export type ToastAction = { label: string; onAction: () => void };

type Toast = { id: number; message: string; tone: ToastTone; action?: ToastAction };

const DURATION_MS = 4000;
/** Com ação ("Desfazer"), o aviso fica mais tempo na tela. */
const ACTION_DURATION_MS = 6000;

const TONES: Record<ToastTone, { box: string; icon: LucideIcon }> = {
  success: { box: "border-success text-success", icon: CircleCheck },
  info: { box: "border-info text-info", icon: Info },
};

const ToastContext = createContext<(message: string, tone?: ToastTone, action?: ToastAction) => void>(() => {});

/**
 * Mostra um aviso rápido: `toast("Meta salva.")`. Precisa do `ToastProvider` da casca.
 * Com ação: `toast("Item removido.", "info", { label: "Desfazer", onAction })`.
 */
export function useToast() {
  return useContext(ToastContext);
}

/**
 * Avisos rápidos de confirmação, no canto inferior (acima da navegação inferior no celular).
 * A região é um popover manual para ficar acima de um `<dialog>` modal aberto.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const regionRef = useRef<HTMLDivElement>(null);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback((message: string, tone: ToastTone = "success", action?: ToastAction) => {
    const id = ++nextId.current;
    // Um aviso por vez: o novo substitui o anterior.
    setToasts([{ id, message, tone, action }]);
  }, []);

  // A região fica sempre aberta (vazia, não ocupa espaço) para o leitor de tela anunciar os avisos.
  // Com um modal aberto depois dela, reabre para voltar ao topo da pilha.
  useEffect(() => {
    const el = regionRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    const open = el.matches(":popover-open");
    if (open && toasts.length && document.querySelector("dialog:modal")) el.hidePopover();
    if (!el.matches(":popover-open")) el.showPopover();
  }, [toasts]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        ref={regionRef}
        popover="manual"
        aria-live="polite"
        className="fixed inset-auto top-20 right-4 left-4 m-0 h-auto w-auto overflow-visible border-0 bg-transparent p-0 sm:left-auto sm:w-[400px] lg:top-auto lg:right-8 lg:bottom-8 print:hidden"
      >
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const { box, icon: Icon } = TONES[toast.tone];
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.action ? ACTION_DURATION_MS : DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [paused, toast.id, toast.action, onDismiss]);

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn("flex items-center gap-2 rounded-md border-l-2 bg-surface py-2 pr-2 pl-4 shadow-md", box)}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 type-body-sm text-text">{toast.message}</p>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onAction();
            onDismiss(toast.id);
          }}
          className="h-10 shrink-0 rounded-sm px-2 type-button text-primary transition-colors duration-150 ease-out hover:bg-surface-muted sm:h-8"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => onDismiss(toast.id)}
        className="grid size-10 shrink-0 place-items-center rounded-sm text-text-secondary transition-colors duration-150 ease-out hover:bg-surface-muted hover:text-text sm:size-8"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
