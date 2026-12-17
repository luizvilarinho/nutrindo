"use client";

import { FileText, LogOut, Mail, MessageCircle, Stethoscope } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { TermText } from "@/components/domain/term-text";
import { Avatar, avatarTone } from "@/components/ui/avatar";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import { firstName, fmtDateFull, fmtTime } from "@/lib/format";
import { SELLER } from "@/lib/legal";
import type { ConsentKind } from "@nutrindo/core";
import { crnLabel, TERM_TITLES } from "@/lib/terms";
import { usePatientProfile } from "@/lib/api/patient-area";
import { useSignOut, useViewer } from "@/lib/api/viewer";
import { whatsappUrl } from "@/lib/whatsapp";
import { PasswordDialog } from "./password-dialog";
import { PatientPageSkeleton } from "./plan-blocks";

const CONSENT_LABELS: Record<ConsentKind, string> = {
  lgpd: "Consentimento LGPD",
  tcle: "TCLE de telenutrição",
};

/** `/p/perfil`: dados, nutricionista, acesso, termos aceitos, privacidade e ajuda, volta ao painel (só nutricionista) e sair. */
export function ProfileView() {
  const query = usePatientProfile();
  const hasNutritionistArea = useViewer().data?.areas.includes("nutritionist") ?? false;
  const signOut = useSignOut();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const toast = useToast();
  const [term, setTerm] = useState<ConsentKind | null>(null);
  if (query.isPending) return <PatientPageSkeleton />;
  if (query.isError) return <ErrorState onRetry={() => query.refetch()} />;

  const patient = query.data;
  const nutritionist = patient.nutritionist;
  const consents = [...patient.consents].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "lgpd" ? -1 : 1));
  const whatsappText = nutritionist ? `Olá, ${firstName(nutritionist.name)}! Aqui é ${firstName(patient.name)}.` : "";
  const dataRequestText = nutritionist
    ? `Olá, ${firstName(nutritionist.name)}! Aqui é ${patient.name}. Sobre os meus dados no Nutrindo, quero pedir (apague o que não for o caso): correção, cópia, exclusão, retirada da autorização.`
    : "";
  const dataRequestMail = nutritionist?.email
    ? `mailto:${nutritionist.email}?subject=${encodeURIComponent("Meus dados no Nutrindo")}&body=${encodeURIComponent(dataRequestText)}`
    : "";

  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar name={patient.name} size="lg" tone={avatarTone(patient.patientId ?? patient.email)} />
        <div className="flex min-w-0 flex-col">
          <h1 className="type-h2 break-words">{patient.name}</h1>
          <p className="type-body break-words text-text-secondary">{patient.email || "Sem e-mail cadastrado"}</p>
        </div>
      </div>

      {nutritionist && (
        <Card>
          <CardHeader title="Quem acompanha você" />
          <div className="flex flex-col">
            <span className="type-body font-medium text-text">{nutritionist.name}</span>
            <span className="type-body-sm text-text-secondary tabular-nums">
              Nutricionista · {crnLabel(nutritionist)}
            </span>
          </div>
          {nutritionist.phone && (
            <a
              href={whatsappUrl(nutritionist.phone, whatsappText)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses("secondary", "md", "self-start")}
            >
              <MessageCircle aria-hidden="true" className="size-4" />
              Falar no WhatsApp
            </a>
          )}
        </Card>
      )}

      <Card>
        <CardHeader title="Acesso" />
        <p className="type-body text-text-secondary">
          {patient.hasPassword
            ? "Você pode entrar com e-mail e senha ou pelo link enviado ao seu e-mail."
            : "Você entra pelo link enviado ao seu e-mail. Se preferir, crie uma senha."}
        </p>
        <Button variant="secondary" className="self-start" onClick={() => setPasswordOpen(true)}>
          {patient.hasPassword ? "Alterar senha" : "Criar senha (opcional)"}
        </Button>
      </Card>

      <Card>
        <CardHeader title="Termos aceitos" />
        {consents.length === 0 ? (
          <p className="type-body text-text-secondary">Nenhum termo aceito ainda.</p>
        ) : (
          <ul className="flex flex-col">
            {consents.map((c) => (
              <li
                key={c.kind}
                className="flex flex-col gap-2 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="type-body font-medium text-text">
                    {CONSENT_LABELS[c.kind]} <span className="text-text-secondary">v{c.version}</span>
                  </span>
                  <span className="type-body-sm text-text-secondary tabular-nums">
                    Aceito em {fmtDateFull(c.acceptedAt)}, às {fmtTime(c.acceptedAt)}
                  </span>
                </div>
                {nutritionist && (
                  <Button variant="ghost" className="self-start sm:self-auto" onClick={() => setTerm(c.kind)}>
                    <FileText aria-hidden="true" className="size-4" />
                    Ver termo
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Privacidade e ajuda" />
        <div className="flex flex-wrap gap-x-6 type-body-sm">
          <a href="/privacidade" className="inline-flex min-h-12 items-center font-medium text-primary hover:underline sm:min-h-10">
            Política de privacidade
          </a>
          <a href="/termos" className="inline-flex min-h-12 items-center font-medium text-primary hover:underline sm:min-h-10">
            Termos de uso
          </a>
        </div>
        {nutritionist && (nutritionist.phone || nutritionist.email) ? (
          <>
            <p className="type-body text-text-secondary">
              Para corrigir seus dados, receber uma cópia, pedir a exclusão ou retirar sua autorização, fale com{" "}
              {firstName(nutritionist.name)}. A mensagem já vai pronta.
            </p>
            <div className="flex flex-wrap gap-2">
              {nutritionist.phone && (
                <a
                  href={whatsappUrl(nutritionist.phone, dataRequestText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses("secondary", "md")}
                >
                  <MessageCircle aria-hidden="true" className="size-4" />
                  Pedir pelo WhatsApp
                </a>
              )}
              {dataRequestMail && (
                <a href={dataRequestMail} className={buttonClasses("secondary", "md")}>
                  <Mail aria-hidden="true" className="size-4" />
                  Pedir por e-mail
                </a>
              )}
            </div>
            {!(nutritionist.phone && nutritionist.email) && (
              <p className="type-body text-text-secondary">
                Se preferir, escreva para{" "}
                <a href={`mailto:${SELLER.email}`} className="font-medium break-words text-primary underline underline-offset-4">
                  {SELLER.email}
                </a>
                .
              </p>
            )}
          </>
        ) : (
          <p className="type-body text-text-secondary">
            Para corrigir seus dados, receber uma cópia, pedir a exclusão ou retirar sua autorização, escreva para{" "}
            <a href={`mailto:${SELLER.email}`} className="font-medium break-words text-primary underline underline-offset-4">
              {SELLER.email}
            </a>
            .
          </p>
        )}
        <p className="type-body text-text-secondary">
          Problemas para entrar ou usar o Nutrindo? Escreva para{" "}
          <a href={`mailto:${SELLER.email}`} className="font-medium break-words text-primary underline underline-offset-4">
            {SELLER.email}
          </a>
          .
        </p>
      </Card>

      {hasNutritionistArea && (
        <Card>
          <CardHeader title="Área do nutricionista" />
          <p className="type-body text-text-secondary">Sua conta também tem o painel do nutricionista.</p>
          <Link href="/inicio" className={buttonClasses("secondary", "md", "self-start")}>
            <Stethoscope aria-hidden="true" className="size-4" />
            Ir para a área do nutricionista
          </Link>
        </Card>
      )}

      <Button
        variant="secondary"
        className="self-start"
        onClick={() => void signOut()}
      >
        <LogOut aria-hidden="true" className="size-4" />
        Sair
      </Button>

      <PasswordDialog
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        onSaved={() => toast("Senha salva.")}
        hasPassword={patient.hasPassword}
      />

      <Dialog
        open={term !== null}
        onClose={() => setTerm(null)}
        size="md"
        placement="bottom"
        title={term ? TERM_TITLES[term] : ""}
        footer={
          <Button variant="secondary" onClick={() => setTerm(null)}>
            Fechar
          </Button>
        }
      >
        {term && nutritionist && <TermText kind={term} nutritionist={nutritionist} />}
      </Dialog>
    </>
  );
}
