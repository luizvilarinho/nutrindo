"use client";

import { MoreHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { buttonClasses, type ButtonVariant } from "./button";

export type MenuItem = {
  label: string;
  onSelect?: () => void;
  /** Navega em vez de chamar `onSelect`. */
  href?: string;
  tone?: "danger";
  icon?: LucideIcon;
  disabled?: boolean;
};

type Props = {
  /** Nome acessível do botão (obrigatório quando só há ícone). */
  label: string;
  items: MenuItem[];
  icon?: LucideIcon;
  /** Texto visível no botão; sem ele o botão é só ícone. */
  text?: ReactNode;
  variant?: ButtonVariant;
  size?: "md" | "sm";
  align?: "start" | "end";
  /** Abre abaixo (padrão) ou acima do botão. */
  side?: "bottom" | "top";
  /** Conteúdo e classes próprios do botão (ex.: avatar e nome); o nome acessível continua sendo `label`. */
  trigger?: { content: ReactNode; className: string };
  className?: string;
};

/** Menu suspenso simples: abre abaixo do botão, fecha com Esc ou clique fora, setas navegam. */
export function Menu({ label, items, icon: Icon = MoreHorizontal, text, variant, size = "md", align = "end", side = "bottom", trigger, className }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Fecha ao esconder a página (estado preservado na navegação).
  useLayoutEffect(() => () => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const first = listRef.current?.querySelector<HTMLElement>("[role=menuitem]:not([aria-disabled=true])");
    first?.focus();
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    const nodes = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])") ?? []);
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      nodes[(i + 1) % nodes.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      nodes[(i - 1 + nodes.length) % nodes.length]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  const itemClass = (item: MenuItem) =>
    cn(
      "flex h-12 w-full items-center gap-2 rounded-sm px-4 text-left type-body-sm whitespace-nowrap outline-none sm:h-10",
      "hover:bg-surface-muted focus-visible:bg-surface-muted",
      item.tone === "danger" ? "text-danger" : "text-text",
      item.disabled && "pointer-events-none opacity-50",
    );

  return (
    <div ref={rootRef} className={cn("relative", className)} onKeyDown={open ? onKeyDown : undefined}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={text && !trigger ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={trigger ? trigger.className : buttonClasses(variant ?? (text ? "secondary" : "icon"), size)}
      >
        {trigger ? (
          trigger.content
        ) : (
          <>
            <Icon aria-hidden="true" className={text ? "size-4" : "size-6"} strokeWidth={text ? 2 : 1.5} />
            {text}
          </>
        )}
      </button>
      {open && (
        <div
          ref={listRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className={cn(
            "absolute z-30 flex min-w-56 flex-col rounded-md border border-border bg-surface p-2 shadow-md",
            side === "top" ? "bottom-full mb-2" : "top-full mt-2",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item) => {
            const ItemIcon = item.icon;
            const content = (
              <>
                {ItemIcon && <ItemIcon aria-hidden="true" className="size-4 shrink-0" />}
                {item.label}
              </>
            );
            if (item.href && !item.disabled) {
              return (
                <Link key={item.label} href={item.href} role="menuitem" className={itemClass(item)} onClick={() => setOpen(false)}>
                  {content}
                </Link>
              );
            }
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                aria-disabled={item.disabled || undefined}
                className={itemClass(item)}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  // O item some com o menu: o diálogo que abrir devolve o foco a este botão ao fechar.
                  triggerRef.current?.focus();
                  item.onSelect?.();
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
