"use client";

import { CreditCard, LogOut } from "lucide-react";
import Link from "next/link";
import { useSignOut } from "@/lib/api/viewer";
import { PLAN_SECTION_HREF } from "@/lib/billing/plans";
import { Dialog } from "../ui/dialog";
import { MONTH_NAV, PATIENT_AREA_NAV, SETTINGS_NAV } from "./nav-config";

const ITEM = "flex h-12 w-full items-center gap-4 rounded-sm px-4 text-left type-body text-text hover:bg-surface-muted";

/** "Mais" da navegação inferior (celular): tela do mês, Configurações, Meu plano, Área do paciente e Sair. */
export function MoreDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const signOut = useSignOut();
  const MonthIcon = MONTH_NAV.icon;
  const SettingsIcon = SETTINGS_NAV.icon;
  const PatientAreaIcon = PATIENT_AREA_NAV.icon;
  return (
    <Dialog open={open} onClose={onClose} title="Mais" placement="bottom" size="sm">
      <nav aria-label="Mais opções" className="-mx-4 flex flex-col">
        <Link href={MONTH_NAV.href} className={ITEM} onClick={onClose}>
          <MonthIcon aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          {MONTH_NAV.label}
        </Link>
        <Link href={SETTINGS_NAV.href} className={ITEM} onClick={onClose}>
          <SettingsIcon aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          {SETTINGS_NAV.label}
        </Link>
        <Link href={PLAN_SECTION_HREF} className={ITEM} onClick={onClose}>
          <CreditCard aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          Meu plano
        </Link>
        <Link href={PATIENT_AREA_NAV.href} className={ITEM} onClick={onClose}>
          <PatientAreaIcon aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          {PATIENT_AREA_NAV.label}
        </Link>
        <button
          type="button"
          className={ITEM}
          onClick={() => {
            onClose();
            void signOut();
          }}
        >
          <LogOut aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          Sair
        </button>
      </nav>
    </Dialog>
  );
}
