"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { usePatientCount } from "@/lib/api/patients";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import { Logo } from "../domain/logo";
import { MONTH_NAV, NUTRITIONIST_NAV, PATIENT_AREA_NAV, SETTINGS_NAV, isNavActive, type NavItem } from "./nav-config";
import { UserMenu } from "./user-menu";

function NavLink({ item, active, count }: { item: NavItem; active: boolean; count?: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={item.label}
      title={item.label}
      className={cn(
        "relative flex h-10 items-center justify-center gap-4 rounded-sm type-button transition-colors duration-150 ease-out lg:justify-start lg:px-4",
        active ? "bg-primary-subtle text-green-800" : "text-text-secondary hover:bg-surface-muted hover:text-text",
      )}
    >
      {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-sm bg-primary" />}
      <Icon aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.5} />
      <span className="hidden lg:inline">{item.label}</span>
      {count !== undefined && <span className="ml-auto hidden type-caption tabular-nums text-text-tertiary lg:inline">{fmtNumber(count)}</span>}
    </Link>
  );
}

function NavLinks({ pathname }: { pathname: string | null }) {
  const count = usePatientCount();
  const activePatients = count.isPending ? undefined : count.active;
  return (
    <ul className="flex flex-col gap-2">
      {[...NUTRITIONIST_NAV, MONTH_NAV].map((item) => (
        <li key={item.href}>
          <NavLink item={item} active={isNavActive(pathname, item)} count={item.href === "/pacientes" ? activePatients : undefined} />
        </li>
      ))}
    </ul>
  );
}

function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

function ActiveSettingsLink() {
  return <NavLink item={SETTINGS_NAV} active={isNavActive(usePathname(), SETTINGS_NAV)} />;
}

/**
 * Barra lateral: 64px no tablet (só ícones), 256px no desktop. Escondida no celular.
 * Só os links rolam: o menu da conta, mais largo que a barra em ícones, abre por cima do conteúdo e não pode
 * ficar dentro de uma área com rolagem, que o cortaria.
 */
export function Sidebar() {
  return (
    <nav
      aria-label="Menu principal"
      className="sticky top-0 z-20 hidden h-dvh w-16 shrink-0 flex-col gap-2 border-r border-border bg-surface pb-6 sm:flex lg:w-64 print:hidden"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pt-6 lg:px-4">
        <Link href="/inicio" aria-label="Nutrindo, início" className="mb-4 flex h-10 items-center justify-center lg:justify-start lg:px-2">
          <Logo nameClassName="hidden lg:inline" />
        </Link>
        <Suspense fallback={<NavLinks pathname={null} />}>
          <ActiveNavLinks />
        </Suspense>
      </div>
      <div className="mx-2 flex flex-col gap-2 border-t border-border pt-4 lg:mx-4">
        <NavLink item={PATIENT_AREA_NAV} active={false} />
        <Suspense fallback={<NavLink item={SETTINGS_NAV} active={false} />}>
          <ActiveSettingsLink />
        </Suspense>
        <UserMenu />
      </div>
    </nav>
  );
}
