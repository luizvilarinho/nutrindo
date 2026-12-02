"use client";

import { Check, Copy, MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { PatientForm } from "@/components/domain/patient-form";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useCopy } from "@/components/ui/use-copy";
import { firstName as firstNameOf, fmtDateFull } from "@/lib/format";
import { inviteUrl } from "@/lib/links";
import { sendInvite, updatePatient } from "@/lib/mock/actions";
import { useDb } from "@/lib/mock/store";
import type { Patient } from "@/lib/mock/types";
import { inviteShareText, whatsappUrl } from "@/lib/whatsapp";

export function EditPatientDialog({ open, onClose, patient }: { open: boolean; onClose: () => void; patient: Patient }) {
  const toast = useToast();
  return (
    <Dialog open={open} onClose={onClose} title="Editar dados" size="lg" placement="bottom">
      {open && (
        <PatientForm
          patientId={patient.id}
          initial={patient}
          submitLabel="Salvar dados"
          onCancel={onClose}
          onSubmit={(values) => {
            const { inviteMode: _inviteMode, ...data } = values;
            void _inviteMode;
            updatePatient(patient.id, data);
            onClose();
            toast("Dados do paciente salvos.");
          }}
        />
      )}
    </Dialog>
  );
}

/** Convite: link para copiar e mandar pelo WhatsApp, ou gerar um convite novo. */
export function InviteDialog({ open, onClose, patient }: { open: boolean; onClose: () => void; patient: Patient }) {
  const db = useDb();
  const [copied, copy] = useCopy();
  const invite = patient.invite;
  const pending = invite?.status === "pendente";
  const firstName = firstNameOf(patient.name);

  let body: ReactNode;
  if (pending && invite) {
    const url = inviteUrl(invite.token);
    body = (
      <>
        <p className="type-body-sm text-text-secondary">
          {invite.channel === "email" && patient.email
            ? `Convite enviado para ${patient.email} em ${fmtDateFull(invite.sentAt)}.`
            : `Link gerado em ${fmtDateFull(invite.sentAt)}.`}{" "}
          Quando {firstName} aceitar, o acesso fica ativo.
        </p>
        <Field label="Link do convite">
          <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
        </Field>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="secondary" onClick={() => copy(url)}>
            {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
            {copied ? "Link copiado" : "Copiar link"}
          </Button>
          <a
            href={whatsappUrl(patient.phone, inviteShareText(patient, db.nutritionist.name, invite.token))}
            target="_blank"
            rel="noreferrer"
            className={buttonClasses("secondary")}
          >
            <MessageCircle aria-hidden="true" className="size-4" />
            Enviar pelo WhatsApp
          </a>
        </div>
        {!patient.phone && <p className="type-body-sm text-text-tertiary">Sem telefone no cadastro: escolha o contato no WhatsApp.</p>}
        {!patient.email && (
          <p className="type-body-sm text-text-tertiary">Sem e-mail no cadastro: {firstName} informa o e-mail ao aceitar, para poder entrar depois.</p>
        )}
      </>
    );
  } else {
    body = (
      <>
        {invite?.status === "expirado" && <Alert tone="warning">O convite anterior expirou. Gere um novo para {firstName} entrar.</Alert>}
        {invite?.status === "revogado" && <Alert tone="info">O convite anterior foi revogado.</Alert>}
        <p className="type-body-sm text-text-secondary">
          {firstName} recebe um link para aceitar o convite e ver o plano no Nutrindo. Um convite novo invalida o anterior.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="primary" disabled={!patient.email} onClick={() => sendInvite(patient.id, "email")}>
            Enviar por e-mail
          </Button>
          <Button variant="secondary" onClick={() => sendInvite(patient.id, "link")}>
            Gerar link
          </Button>
        </div>
        {!patient.email && (
          <p className="type-body-sm text-text-tertiary">
            Sem e-mail: gere o link e envie pelo WhatsApp. {firstName} informa o e-mail ao aceitar, para poder entrar depois.
          </p>
        )}
      </>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} title="Convite" placement="bottom">
      {body}
    </Dialog>
  );
}
