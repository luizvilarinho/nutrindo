"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

export type TabItem = {
  href: string;
  label: string;
  /** Ativo só com o caminho exato (ex.: aba "Resumo" na raiz). */
  exact?: boolean;
};

/** Abas que são links. Use dentro de `<Suspense>` (lê o pathname). */
export function TabsNav({ items, label }: { items: TabItem[]; label: string }) {
  const pathname = usePathname();
  return <TabsNavView items={items} label={label} pathname={pathname} />;
}

/** Versão sem hook, para o fallback do `<Suspense>` (nenhuma aba ativa). */
export function TabsNavView({ items, label, pathname }: { items: TabItem[]; label: string; pathname: string | null }) {
  const navRef = useRef<HTMLElement>(null);

  // No celular as abas rolam na horizontal: traz a ativa para a área visível.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const left = active.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft || left + active.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = left - (nav.clientWidth - active.offsetWidth) / 2;
    }
  }, [pathname]);

  return (
    // A linha de baixo é uma sombra interna: com borda e `-mb-px` nas abas o conteúdo passa 1px da altura
    // e o navegador mostra uma rolagem vertical.
    <nav
      ref={navRef}
      aria-label={label}
      className="flex gap-2 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-border)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {items.map((item) => {
        const active =
          pathname !== null && (pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`)));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-12 shrink-0 items-center gap-2 border-b-2 px-4 type-button whitespace-nowrap transition-colors duration-150 ease-out",
              active ? "border-primary text-green-800" : "border-transparent text-text-secondary hover:text-text",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
