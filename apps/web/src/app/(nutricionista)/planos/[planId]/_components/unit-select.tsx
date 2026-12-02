"use client";

import { Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { fmtQuantity } from "@/lib/format";
import type { HouseholdMeasure } from "@nutrindo/core";

type Props = {
  /** Nome do alimento, para os rótulos acessíveis. */
  name: string;
  measures: HouseholdMeasure[];
  /** Medida atual; `null` = gramas. */
  value: string | null;
  title?: string;
  onSelect: (measureId: string | null) => void;
  /** Sem ela (alimento fora do catálogo), não há "Nova medida…". */
  onNew?: () => void;
  onEdit: (measure: HouseholdMeasure) => void;
  onDelete: (measure: HouseholdMeasure) => void;
  /** Medidas que podem ser editadas e excluídas (as outras só são escolhidas). */
  canManage?: (measure: HouseholdMeasure) => boolean;
  className?: string;
};

const OPTION = "[data-unit-option]";

/**
 * Unidade da quantidade: "g", as medidas caseiras do alimento (com editar e excluir) e "Nova medida…".
 * O painel abre abaixo e se posiciona pelo ancestral `relative` mais próximo.
 * Esc fecha e devolve o foco, clique ou foco fora fecha, setas navegam entre as opções, Tab chega aos botões.
 */
export function UnitSelect({ name, measures, value, title, onSelect, onNew, onEdit, onDelete, canManage = () => true, className }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const current = measures.find((m) => m.id === value) ?? null;
  const currentText = current?.label ?? "g";

  // Fecha ao esconder a página (estado preservado na navegação).
  useLayoutEffect(() => () => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const options = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(OPTION) ?? []);
    (options.find((o) => o.getAttribute("aria-current") === "true") ?? options[0])?.focus();
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  /** Fecha, devolve o foco ao botão e só então segue (o diálogo aberto depois devolve o foco a ele). */
  function closeThen(next?: () => void) {
    setOpen(false);
    triggerRef.current?.focus();
    next?.();
  }

  function onPanelKeyDown(e: KeyboardEvent) {
    // Os atalhos da linha (Alt+setas, Ctrl+D) não valem dentro do painel.
    e.stopPropagation();
    const options = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(OPTION) ?? []);
    const active = document.activeElement as HTMLElement;
    // Num botão de editar/excluir: conta a partir da opção da mesma linha.
    let i = options.indexOf(active);
    if (i < 0) i = options.filter((o) => o.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING).length - 1;
    if (e.key === "Escape") {
      e.preventDefault();
      closeThen();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      options[(i + 1) % options.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      options[(i - 1 + options.length) % options.length]?.focus();
    }
  }

  const optionClass = "flex h-12 min-w-0 flex-1 items-center gap-2 rounded-sm px-2 text-left type-body-sm text-text outline-none hover:bg-surface-muted focus-visible:bg-surface-muted sm:h-10";

  function option(id: string | null, label: string, grams?: number) {
    const selected = id === (current?.id ?? null);
    return (
      <button
        type="button"
        data-unit-option=""
        aria-current={selected || undefined}
        onClick={() => closeThen(selected ? undefined : () => onSelect(id))}
        className={optionClass}
      >
        <Check aria-hidden="true" className={cn("size-4 shrink-0 text-primary", !selected && "invisible")} />
        <span className="min-w-0 flex-1 truncate" title={label}>
          {label}
        </span>
        {grams != null && <span className="shrink-0 type-caption tabular-nums text-text-tertiary">{fmtQuantity(grams)} g</span>}
      </button>
    );
  }

  return (
    <div
      ref={rootRef}
      className={className}
      onBlur={(e) => {
        if (open && !rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Unidade de ${name}: ${currentText}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={title}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="flex h-12 w-full min-w-0 items-center gap-2 rounded-sm border border-border-strong bg-surface pr-2 pl-2 text-left type-body-sm text-text focus:border-primary sm:h-10"
      >
        <span className="min-w-0 flex-1 truncate">{currentText}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
      </button>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={`Unidade de ${name}`}
          onKeyDown={onPanelKeyDown}
          className="absolute inset-x-0 top-full z-30 mt-2 flex flex-col rounded-md border border-border bg-surface p-2 shadow-md @xl:left-auto @xl:w-72"
        >
          {option(null, "g")}
          {measures.map((m) => (
            <div key={m.id} className="flex min-w-0 items-center">
              {option(m.id, m.label, m.grams)}
              {canManage(m) && (
                <>
              <button
                type="button"
                aria-label={`Editar medida ${m.label}`}
                onClick={() => closeThen(() => onEdit(m))}
                className={buttonClasses("icon", "md")}
              >
                <Pencil aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                aria-label={`Excluir medida ${m.label}`}
                onClick={() => closeThen(() => onDelete(m))}
                className={buttonClasses("icon", "md", "hover:text-danger")}
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
                </>
              )}
            </div>
          ))}
          {onNew && (
            <div className="mt-2 border-t border-border pt-2">
              <button type="button" data-unit-option="" onClick={() => closeThen(onNew)} className={cn(optionClass, "w-full text-primary")}>
                <Plus aria-hidden="true" className="size-4 shrink-0" />
                Nova medida…
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
