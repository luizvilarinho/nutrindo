"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { enterDemoAsNutritionist, signInPatient } from "@/lib/mock/actions";
import { getPatient, patientNeedsConsent, usableInviteToken } from "@/lib/mock/selectors";
import { useDb } from "@/lib/mock/store";
import type { Patient } from "@/lib/mock/types";
import { Logo } from "../domain/logo";
import { Button, buttonClasses } from "../ui/button";
import { Card } from "../ui/card";

const DEMO_PATIENTS = ["p-marina", "p-rafael", "p-tiago"];

/** Paciente só entra na área dele ativo e com os aceites (LGPD e, a distância, TCLE) registrados. */
function canEnter(p: Patient): boolean {
  return p.active && !patientNeedsConsent(p);
}

/**
 * Mostra a área só para a sessão do papel pedido. Sem redirecionar (evita laços):
 * oferece entrar como alguém da demonstração ou voltar para a entrada.
 * Paciente desativado ou sem aceite não vê o plano, mesmo com a sessão aberta.
 */
export function RequireRole({ role, children }: { role: "nutricionista" | "paciente"; children: ReactNode }) {
  const db = useDb();
  const session = db.session;
  const sessionPatient = session?.role === "paciente" ? getPatient(db, session.patientId) : null;
  if (session?.role === role && (role === "nutricionista" || (sessionPatient && canEnter(sessionPatient)))) {
    return children;
  }
  const demoPatients = DEMO_PATIENTS.map((id) => getPatient(db, id)).filter((p): p is Patient => p !== null && canEnter(p));
  const blocked = role === "paciente" ? sessionPatient : null;
  const inviteToken = blocked && blocked.active ? usableInviteToken(blocked) : null;

  let title = role === "nutricionista" ? "Esta área é para nutricionistas" : "Esta área é para pacientes";
  let text = role === "nutricionista" ? "Entre como nutricionista para ver o painel." : "Entre como um paciente da demonstração para ver o plano.";
  if (blocked && !blocked.active) {
    title = "Seu acesso está pausado";
    text = "Fale com quem acompanha você para voltar a ver o plano.";
  } else if (blocked) {
    title = "Falta sua autorização";
    text = inviteToken
      ? "Antes de ver o plano, leia e aceite os termos do convite."
      : "Antes de ver o plano, você precisa aceitar o convite. Peça um novo convite a quem acompanha você.";
  }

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
          {role === "nutricionista" ? (
            <Button variant="primary" onClick={enterDemoAsNutritionist}>
              Entrar como {db.nutritionist.name || "nutricionista"} (demonstração)
            </Button>
          ) : (
            demoPatients.map((p) => (
              <Button key={p.id} variant="secondary" onClick={() => signInPatient(p.id)}>
                Entrar como {p.name}
              </Button>
            ))
          )}
          <Link href="/" className={buttonClasses("ghost")}>
            Ir para a entrada
          </Link>
        </div>
      </Card>
    </div>
  );
}
