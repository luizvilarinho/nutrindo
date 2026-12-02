"use client";

import { FileText, LogOut, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TermText } from "@/components/domain/term-text";
import { Avatar, avatarTone } from "@/components/ui/avatar";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { firstName, fmtDateFull, fmtTime } from "@/lib/format";
import { signOut } from "@/lib/mock/actions";
import type { ConsentKind } from "@/lib/mock/types";
import { crnLabel, TERM_TITLES } from "@/lib/terms";
import { whatsappUrl } from "@/lib/whatsapp";
import { usePatientArea } from "../_lib/patient-area";
import { PasswordDialog } from "./password-dialog";

const CONSENT_LABELS: Record<ConsentKind, string> = {
  lgpd: "Consentimento LGPD",
  tcle: "TCLE de telenutrição",
};

/** `/p/perfil`: dados, nutricionista, acesso, termos aceitos e sair. */
export function ProfileView() {
  const { db, patient } = usePatientArea();
  const router = useRouter();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const toast = useToast();
  const [term, setTerm] = useState<ConsentKind | null>(null);
  if (!patient) return null;

  const nutritionist = db.nutritionist;
  const consents = [...patient.consents].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "lgpd" ? -1 : 1));
  const whatsappText = `Olá, ${firstName(nutritionist.name)}! Aqui é ${firstName(patient.name)}.`;

  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar name={patient.name} size="lg" tone={avatarTone(patient.id)} />
        <div className="flex min-w-0 flex-col">
          <h1 className="type-h2 break-words">{patient.name}</h1>
          <p className="type-body break-words text-text-secondary">{patient.email ?? "Sem e-mail cadastrado"}</p>
        </div>
      </div>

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
                <Button variant="ghost" className="self-start sm:self-auto" onClick={() => setTerm(c.kind)}>
                  <FileText aria-hidden="true" className="size-4" />
                  Ver termo
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Button
        variant="secondary"
        className="self-start"
        onClick={() => {
          signOut();
          router.push("/entrar/paciente");
        }}
      >
        <LogOut aria-hidden="true" className="size-4" />
        Sair
      </Button>

      <PasswordDialog
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        onSaved={() => toast("Senha salva.")}
        patientId={patient.id}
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
        {term && <TermText kind={term} nutritionist={nutritionist} />}
      </Dialog>
    </>
  );
}
