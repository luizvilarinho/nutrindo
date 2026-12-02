"use client";

import { CreditCard, LogOut, Repeat, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/mock/actions";
import { useDb } from "@/lib/mock/store";
import { Avatar } from "../ui/avatar";
import { Menu } from "../ui/menu";

/** Avatar + nome + CRN no rodapé da barra lateral, com menu (Configurações, troca de perfil, Sair). */
export function UserMenu() {
  const db = useDb();
  const router = useRouter();
  const { name, crnRegion, crnNumber } = db.nutritionist;

  return (
    <Menu
      label={`${name}, CRN-${crnRegion} ${crnNumber}. Abrir menu da conta`}
      side="top"
      align="start"
      trigger={{
        className: "flex w-full items-center justify-center gap-2 rounded-sm p-2 text-left hover:bg-surface-muted lg:justify-start",
        content: (
          <>
            <Avatar name={name || "N"} tone="green" />
            <span className="hidden min-w-0 flex-col lg:flex">
              <span className="truncate type-body-sm font-medium">{name}</span>
              <span className="type-caption text-text-tertiary">
                CRN-{crnRegion} {crnNumber}
              </span>
            </span>
          </>
        ),
      }}
      items={[
        { label: "Configurações", href: "/configuracoes", icon: Settings },
        { label: "Meu plano", href: "/configuracoes#meu-plano", icon: CreditCard },
        { label: "Trocar perfil (demonstração)", href: "/", icon: Repeat },
        {
          label: "Sair",
          icon: LogOut,
          onSelect: () => {
            signOut();
            router.push("/entrar");
          },
        },
      ]}
    />
  );
}
