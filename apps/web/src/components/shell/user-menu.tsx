"use client";

import { CreditCard, LogOut, Settings } from "lucide-react";
import { useSignOut, useViewer } from "@/lib/api/viewer";
import { PLAN_SECTION_HREF } from "@/lib/billing/plans";
import { Avatar } from "../ui/avatar";
import { Menu } from "../ui/menu";
import { PATIENT_AREA_NAV } from "./nav-config";

/** Avatar + nome + CRN no rodapé da barra lateral, com menu (Configurações, Meu plano, Área do paciente e Sair). */
export function UserMenu() {
  const nutritionist = useViewer().data?.nutritionist;
  const signOut = useSignOut();
  const name = nutritionist?.name ?? "";
  const crn = nutritionist ? `CRN-${nutritionist.crnRegion} ${nutritionist.crnNumber}` : "";

  return (
    <Menu
      label={`${name}, ${crn}. Abrir menu da conta`}
      side="top"
      align="start"
      trigger={{
        className: "flex w-full items-center justify-center gap-2 rounded-sm p-2 text-left hover:bg-surface-muted lg:justify-start",
        content: (
          <>
            <Avatar name={name || "N"} tone="green" />
            <span className="hidden min-w-0 flex-col lg:flex">
              <span className="truncate type-body-sm font-medium">{name}</span>
              <span className="type-caption text-text-tertiary">{crn}</span>
            </span>
          </>
        ),
      }}
      items={[
        { label: "Configurações", href: "/configuracoes", icon: Settings },
        { label: "Meu plano", href: PLAN_SECTION_HREF, icon: CreditCard },
        { label: PATIENT_AREA_NAV.label, href: PATIENT_AREA_NAV.href, icon: PATIENT_AREA_NAV.icon },
        {
          label: "Sair",
          icon: LogOut,
          onSelect: () => void signOut(),
        },
      ]}
    />
  );
}
