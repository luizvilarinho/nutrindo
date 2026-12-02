"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { cn } from "@/lib/cn";
import { MoreDialog } from "./more-dialog";
import { NUTRITIONIST_NAV, PATIENT_NAV, isNavActive, type NavItem } from "./nav-config";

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

const BAR = "fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-surface px-2 pt-2 pb-4 print:hidden";

/** Navegação inferior do nutricionista (celular): 4 áreas + "Mais". */
export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <>
      <nav aria-label="Menu principal" className={cn(BAR, "sm:hidden")}>
        <Suspense fallback={<Links items={NUTRITIONIST_NAV} pathname={null} />}>
          <ActiveLinks items={NUTRITIONIST_NAV} />
        </Suspense>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMoreOpen(true)}
          className={cn(ITEM, "text-text-secondary")}
        >
          <Pill item={{ href: "#", label: "Mais", icon: MoreHorizontal }} active={false} />
        </button>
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
