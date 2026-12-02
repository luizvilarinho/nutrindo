"use client";

import Link from "next/link";
import { useState } from "react";
import { useSignOut } from "@/lib/api/viewer";
import { Logo } from "../domain/logo";
import { Button, buttonClasses } from "../ui/button";
import { Card } from "../ui/card";

type Props = {
  title: string;
  text: string;
  /** Convite que ainda serve para completar o aceite. */
  inviteToken?: string | null;
  /** A área que a pessoa tem, quando é outra. */
  home?: { href: string; label: string } | null;
};

/** Cartão de área sem acesso (papel errado, acesso pausado ou aceite pendente), com saída para a área certa. */
export function AreaBlocked({ title, text, inviteToken, home }: Props) {
  const signOut = useSignOut();
  const [leaving, setLeaving] = useState(false);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-12">
      <Logo />
      <Card className="w-full max-w-[440px]">
        <h1 className="type-h3">{title}</h1>
        <p className="type-body text-text-secondary">{text}</p>
        <div className="flex flex-col gap-2">
          {inviteToken && (
            <Link href={`/convite/${inviteToken}`} className={buttonClasses("primary")}>
              Abrir o convite
            </Link>
          )}
          {home && (
            <Link href={home.href} className={buttonClasses(inviteToken ? "secondary" : "primary")}>
              {home.label}
            </Link>
          )}
          <Button
            variant="ghost"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOut();
            }}
          >
            {leaving ? "Saindo…" : "Sair"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
