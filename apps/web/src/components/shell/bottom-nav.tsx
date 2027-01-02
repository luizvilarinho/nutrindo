"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { cn } from "@/lib/cn";
import { MoreDialog } from "./more-dialog";
import { MONTH_NAV, NUTRITIONIST_NAV, PATIENT_NAV, SETTINGS_NAV, isNavActive, type NavItem } from "./nav-config";

const ITEM = "flex min-w-0 flex-1 flex-col items-center type-caption";

function Pill({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <>
      <span className={cn("grid h-8 w-14 place-items-center rounded-md", active && "bg-green-100")}>
        <Icon aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </span>
      <span className="truncate">{item.shortLabel ?? item.label}</span>
    </>
  );
}

function Links({ items, pathname }: { items: NavItem[]; pathname: string | null }) {
  return items.map((item) => {
    const active = isNavActive(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(ITEM, active ? "text-green-800" : "text-text-secondary")}
      >
        <Pill item={item} active={active} />
      </Link>
    );
  });
}

function ActiveLinks({ items }: { items: NavItem[] }) {
  return <Links items={items} pathname={usePathname()} />;
}

const MORE: NavItem = { href: "#", label: "Mais", icon: MoreHorizontal, match: [MONTH_NAV.href, SETTINGS_NAV.href] };

/** Fica marcado nas telas que só se abrem por ele. */
function MoreButton({ pathname, onClick }: { pathname: string | null; onClick: () => void }) {
  const active = isNavActive(pathname, MORE);
  return (
    <button type="button" aria-haspopup="dialog" onClick={onClick} className={cn(ITEM, active ? "text-green-800" : "text-text-secondary")}>
      <Pill item={MORE} active={active} />
    </button>
  );
}

function ActiveMoreButton({ onClick }: { onClick: () => void }) {
  return <MoreButton pathname={usePathname()} onClick={onClick} />;
}

const BAR = "fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-surface px-2 pt-2 pb-4 print:hidden";

/** Navegação inferior do nutricionista (celular): 4 áreas + "Mais", que tem a tela do mês. */
export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const openMore = () => setMoreOpen(true);
  return (
    <>
      <nav aria-label="Menu principal" className={cn(BAR, "sm:hidden")}>
        <Suspense fallback={<Links items={NUTRITIONIST_NAV} pathname={null} />}>
          <ActiveLinks items={NUTRITIONIST_NAV} />
        </Suspense>
        <Suspense fallback={<MoreButton pathname={null} onClick={openMore} />}>
          <ActiveMoreButton onClick={openMore} />
        </Suspense>
      </nav>
      <MoreDialog open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  );
}

/** Navegação inferior do paciente (abaixo de 640px). */
export function PatientBottomNav() {
  return (
    <nav aria-label="Menu" className={cn(BAR, "sm:hidden")}>
      <Suspense fallback={<Links items={PATIENT_NAV} pathname={null} />}>
        <ActiveLinks items={PATIENT_NAV} />
      </Suspense>
    </nav>
  );
}
