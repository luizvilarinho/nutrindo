import type { ReactNode } from "react";
import { ToastProvider } from "../ui/toast";
import { BottomNav } from "./bottom-nav";
import { Sidebar } from "./sidebar";
import { SkipLink } from "./skip-link";
import { Topbar } from "./topbar";

/**
 * Casca do nutricionista: barra lateral (tablet/desktop), barra superior e navegação inferior (celular).
 * O `main` não tem largura máxima: cada página usa `PageContainer`.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <SkipLink />
      <div className="flex min-h-dvh">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main id="conteudo" className="flex flex-1 flex-col pb-24 sm:pb-0 print:pb-0">
            {children}
          </main>
        </div>
        <BottomNav />
      </div>
    </ToastProvider>
  );
}
