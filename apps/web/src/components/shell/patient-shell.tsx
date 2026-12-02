"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { getPatient } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import { Logo } from "../domain/logo";
import { Avatar } from "../ui/avatar";
import { ToastProvider } from "../ui/toast";
import { PatientBottomNav } from "./bottom-nav";
import { PATIENT_NAV, isNavActive } from "./nav-config";
import { SkipLink } from "./skip-link";

const TOP_ITEMS = PATIENT_NAV.filter((i) => i.href !== "/p/perfil");

function TopLinks({ pathname }: { pathname: string | null }) {
  return TOP_ITEMS.map((item) => {
    const active = isNavActive(pathname, item);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-10 items-center gap-2 rounded-sm px-4 type-button transition-colors duration-150 ease-out",
          active ? "bg-primary-subtle text-green-800" : "text-text-secondary hover:bg-surface-muted hover:text-text",
        )}
      >
        <Icon aria-hidden="true" className="size-4" />
        {item.label}
      </Link>
    );
  });
}

function ActiveTopLinks() {
  return <TopLinks pathname={usePathname()} />;
}

/** Casca da área do paciente: barra superior, coluna de até 640px e navegação inferior no celular. */
export function PatientShell({ children }: { children: ReactNode }) {
  const db = useDb();
  const patient = db.session?.role === "paciente" ? getPatient(db, db.session.patientId) : null;
  return (
    <ToastProvider>
      <SkipLink />
      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b border-border bg-surface px-4 sm:px-8 print:hidden">
          <Link href="/p/hoje" aria-label="Nutrindo, hoje">
            <Logo />
          </Link>
          <nav aria-label="Menu" className="hidden flex-1 justify-center gap-2 sm:flex">
            <Suspense fallback={<TopLinks pathname={null} />}>
              <ActiveTopLinks />
            </Suspense>
          </nav>
          <span className="flex-1 sm:hidden" />
          <Link href="/p/perfil" aria-label="Seu perfil" className="rounded-full">
            <Avatar name={patient?.name ?? "?"} size="sm" />
          </Link>
        </header>
        <main id="conteudo" className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-6 px-4 pt-6 pb-32 sm:gap-8 sm:px-0 sm:pt-12 sm:pb-16">
          {children}
        </main>
        <PatientBottomNav />
      </div>
    </ToastProvider>
  );
}
