"use client";

import { LogOut, Repeat, Settings } from "lucide-react";
import { useSignOut, useViewer } from "@/lib/api/viewer";
import { Avatar } from "../ui/avatar";
import { Menu } from "../ui/menu";

/** Avatar + nome + CRN no rodapé da barra lateral, com menu (Configurações, troca de perfil, Sair). */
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
        { label: "Trocar perfil (demonstração)", href: "/", icon: Repeat },
        {
          label: "Sair",
          icon: LogOut,
          onSelect: () => void signOut(),
        },
      ]}
    />
  );
}
