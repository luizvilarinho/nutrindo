"use client";

import { ArrowRight, Eraser, Link2Off, RotateCcw, Stethoscope, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Logo } from "@/components/domain/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { enterDemoAsNutritionist, signInPatient } from "@/lib/mock/actions";
import { getPatient } from "@/lib/mock/selectors";
import { resetDb, useDb, useHydrated } from "@/lib/mock/store";

function Shortcut({ title, detail, onClick, disabled }: { title: string; detail: string; onClick: () => void; disabled?: boolean }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="flex min-h-18 w-full items-center gap-4 px-4 py-2 text-left transition-colors duration-150 ease-out hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 sm:px-6"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">{title}</span>
          <span className="type-body-sm text-text-tertiary">{detail}</span>
        </span>
        <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
      </button>
    </li>
  );
}

function RoleCard({ href, icon, title, text }: { href: string; icon: ReactNode; title: string; text: string }) {
  return (
    <Link
      href={href}
      className="flex items-start gap-4 rounded-md border border-border bg-surface p-4 transition-colors duration-150 ease-out hover:border-primary hover:bg-primary-subtle sm:p-6"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-peach-50 text-peach-700">{icon}</span>
      <span className="flex flex-col gap-2">
        <span className="type-h4">{title}</span>
        <span className="type-body-sm text-text-secondary">{text}</span>
      </span>
    </Link>
  );
}

/** Entrada da demonstração: escolha de perfil, atalhos de cenários e reset dos dados. */
export function DemoEntry() {
  const router = useRouter();
  const hydrated = useHydrated();
  const db = useDb();
  const [confirm, setConfirm] = useState<"demo" | "vazio" | null>(null);
  const has = (id: string) => hydrated && getPatient(db, id) !== null;

  const asPatient = (id: string) => {
    signInPatient(id);
    router.push("/p/hoje");
  };

  return (
    <main className="mx-auto flex w-full max-w-[880px] flex-col gap-8 px-4 py-8 sm:px-6 sm:py-16">
      <div className="flex flex-col gap-4">
        <Logo />
        <h1 className="type-h1">Demonstração do Nutrindo</h1>
        <p className="type-body-lg text-text-secondary">
          Escolha um perfil ou use um atalho para abrir um cenário pronto. Os dados ficam só neste navegador.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <RoleCard
          href="/entrar"
          icon={<Stethoscope aria-hidden="true" className="size-6" strokeWidth={1.5} />}
          title="Sou nutricionista"
          text="Entre com e-mail e senha para montar e acompanhar planos."
        />
        <RoleCard
          href="/entrar/paciente"
          icon={<UserRound aria-hidden="true" className="size-6" strokeWidth={1.5} />}
          title="Sou paciente"
          text="Entre com o link enviado por e-mail, sem senha."
        />
      </div>

      <Card padding="flush" aria-labelledby="atalhos">
        <div className="flex flex-col gap-2 px-4 pt-4 pb-2 sm:px-6 sm:pt-6">
          <h2 id="atalhos" className="type-h4">
            Atalhos da demonstração
          </h2>
          <p className="type-body-sm text-text-tertiary">Entram direto, sem senha.</p>
        </div>
        <ul className="flex flex-col divide-y divide-border border-t border-border">
          <Shortcut
            title={`Entrar como ${hydrated ? db.nutritionist.name : "Ana Ribeiro"} (nutricionista)`}
            detail="Painel com 48 pacientes, planos, rascunhos e check-ins"
            onClick={() => {
              enterDemoAsNutritionist();
              router.push("/inicio");
            }}
            disabled={!hydrated}
          />
          <Shortcut title="Entrar como Marina (paciente)" detail="Plano publicado e check-ins de 30 dias" onClick={() => asPatient("p-marina")} disabled={!has("p-marina")} />
          <Shortcut
            title="Entrar como Rafael (paciente)"
            detail="Plano publicado ainda não lido: abrir registra a leitura"
            onClick={() => asPatient("p-rafael")}
            disabled={!has("p-rafael")}
          />
          <Shortcut title="Entrar como Tiago (paciente)" detail="Ainda sem plano publicado" onClick={() => asPatient("p-tiago")} disabled={!has("p-tiago")} />
          <Shortcut
            title="Abrir o convite da Beatriz"
            detail="Convite pendente com consentimento LGPD e TCLE de telenutrição"
            onClick={() => router.push("/convite/convite-beatriz")}
            disabled={!has("p-beatriz")}
          />
          <Shortcut title="Abrir um link mágico expirado" detail="Tela de link vencido ou já usado" onClick={() => router.push("/link/expirado")} />
        </ul>
      </Card>

      <Card aria-labelledby="dados">
        <h2 id="dados" className="type-h4">
          Dados da demonstração
        </h2>
        <p className="type-body-sm text-text-secondary">
          Restaure os dados de exemplo a qualquer momento, ou comece com uma conta vazia para ver as telas sem dados.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="secondary" onClick={() => setConfirm("demo")} disabled={!hydrated}>
            <RotateCcw aria-hidden="true" className="size-4" />
            Restaurar dados de exemplo
          </Button>
          <Button variant="secondary" onClick={() => setConfirm("vazio")} disabled={!hydrated}>
            <Eraser aria-hidden="true" className="size-4" />
            Começar com conta vazia
          </Button>
        </div>
      </Card>

      <p className="flex items-center gap-2 type-caption text-text-tertiary">
        <Link2Off aria-hidden="true" className="size-4" />
        Sem servidor: nada é enviado. E-mails e links são simulados.
      </p>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "vazio" ? "Começar com conta vazia?" : "Restaurar dados de exemplo?"}
        description="Isso apaga as alterações feitas nesta demonstração."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (confirm) resetDb(confirm);
                setConfirm(null);
              }}
            >
              {confirm === "vazio" ? "Começar vazia" : "Restaurar"}
            </Button>
          </>
        }
      />
    </main>
  );
}
