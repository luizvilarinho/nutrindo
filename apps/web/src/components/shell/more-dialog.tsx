"use client";

import { LogOut, Repeat } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/mock/actions";
import { Dialog } from "../ui/dialog";
import { SETTINGS_NAV } from "./nav-config";

const ITEM = "flex h-12 w-full items-center gap-4 rounded-sm px-4 text-left type-body text-text hover:bg-surface-muted";

/** "Mais" da navegação inferior (celular): Configurações, troca de perfil e Sair. */
export function MoreDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const SettingsIcon = SETTINGS_NAV.icon;
  return (
    <Dialog open={open} onClose={onClose} title="Mais" placement="bottom" size="sm">
      <nav aria-label="Mais opções" className="-mx-4 flex flex-col">
        <Link href={SETTINGS_NAV.href} className={ITEM} onClick={onClose}>
          <SettingsIcon aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          {SETTINGS_NAV.label}
        </Link>
        <Link href="/" className={ITEM} onClick={onClose}>
          <Repeat aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          Trocar perfil (demonstração)
        </Link>
        <button
          type="button"
          className={ITEM}
          onClick={() => {
            onClose();
            signOut();
            router.push("/entrar");
          }}
        >
          <LogOut aria-hidden="true" className="size-6 text-text-secondary" strokeWidth={1.5} />
          Sair
        </button>
      </nav>
    </Dialog>
  );
}
