"use client";

import { LoaderCircle, Link2Off, MailQuestion } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { buttonClasses } from "@/components/ui/button";
import { resolveMagicToken, signInPatient } from "@/lib/mock/actions";
import { useHydrated } from "@/lib/mock/store";

/**
 * Abertura do link mágico: valida e entra como paciente. Se faltar o aceite, segue para o convite
 * sem abrir a sessão (ela só abre ao aceitar); sem convite válido, pede um convite.
 */
export function MagicLinkStatus({ token }: { token: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const resolved = hydrated ? resolveMagicToken(token) : null;
  const blocked = resolved !== null && resolved.needsConsent && !resolved.inviteToken;
  const patientId = resolved && !resolved.needsConsent ? resolved.patientId : null;
  const target = !resolved || blocked ? null : resolved.needsConsent ? `/convite/${resolved.inviteToken}` : "/p/hoje";

  useEffect(() => {
    if (!target) return;
    if (patientId) signInPatient(patientId);
    router.replace(target);
  }, [patientId, target, router]);

  if (blocked) {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-peach-50 text-peach-700">
          <MailQuestion aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="type-h2">Falta sua autorização</h1>
          <p className="type-body text-text-secondary">
            Para entrar, você precisa aceitar o convite de quem acompanha você. Peça um novo convite para continuar.
          </p>
        </div>
        <Link href="/entrar/paciente" className={buttonClasses("secondary")}>
          Voltar para a entrada
        </Link>
      </>
    );
  }

  if (!hydrated || resolved) {
    return (
      <div role="status" className="flex flex-col items-center gap-4 py-8 text-center">
        <LoaderCircle aria-hidden="true" className="size-8 animate-spin text-primary motion-reduce:animate-none" strokeWidth={1.5} />
        <p className="type-body text-text-secondary">Validando seu link…</p>
      </div>
    );
  }

  return (
    <>
      <span className="grid size-12 place-items-center rounded-md bg-peach-50 text-peach-700">
        <Link2Off aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Este link expirou ou já foi usado</h1>
        <p className="type-body text-text-secondary">Por segurança, cada link vale por 15 minutos e só pode ser usado uma vez. Peça um novo para entrar.</p>
      </div>
      <Link href="/entrar/paciente" className={buttonClasses("primary")}>
        Pedir novo link
      </Link>
    </>
  );
}
