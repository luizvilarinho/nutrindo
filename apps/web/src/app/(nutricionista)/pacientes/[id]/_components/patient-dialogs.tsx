"use client";

import { Check, Copy, MessageCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PatientForm } from "@/components/domain/patient-form";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useCopy } from "@/components/ui/use-copy";
import { useCreateInvite } from "@/lib/api/invites";
import { useUpdatePatient } from "@/lib/api/patients";
import { useViewer } from "@/lib/api/viewer";
import { errorMessage } from "@/lib/api/errors";
import { firstName as firstNameOf, fmtDateFull } from "@/lib/format";
import { inviteUrl } from "@/lib/links";
import { inviteShareText, whatsappUrl } from "@/lib/whatsapp";
import type { Patient } from "@nutrindo/core";

const EMAIL_FAILED = "Não foi possível enviar o e-mail. Copie o link e envie você.";

export function EditPatientDialog({ open, onClose, patient }: { open: boolean; onClose: () => void; patient: Patient }) {
  const toast = useToast();
  const update = useUpdatePatient();
  return (
    <Dialog
      open={open}
      onClose={() => {
        update.reset();
        onClose();
      }}
      title="Editar dados"
      size="lg"
      placement="bottom"
    >
      {open && (
        <PatientForm
          initial={patient}
          submitLabel="Salvar dados"
          pending={update.isPending}
          error={update.error}
          onCancel={() => {
            update.reset();
            onClose();
          }}
          onSubmit={(values) => {
            const { inviteMode: _inviteMode, ...data } = values;
            void _inviteMode;
            update.mutate(
              { id: patient.id, data },
              {
                onSuccess: () => {
                  update.reset();
                  onClose();
                  toast("Dados do paciente salvos.");
                },
              },
            );
          }}
        />
      )}
    </Dialog>
  );
}

type InviteDialogProps = {
  open: boolean;
  onClose: () => void;
  patient: Patient;
  /** O convite por e-mail do cadastro não saiu: o aviso aparece no lugar do "enviado". */
  emailFailed?: boolean;
};

/** Convite: link para copiar e mandar pelo WhatsApp, ou gerar um convite novo. */
export function InviteDialog({ open, onClose, patient, emailFailed: initialEmailFailed = false }: InviteDialogProps) {
  const viewer = useViewer();
  const nutritionistName = viewer.data?.nutritionist?.name ?? "";
  const create = useCreateInvite();
  const [emailFailed, setEmailFailed] = useState(initialEmailFailed);
  const [copied, copy, copyFailed] = useCopy();
  const invite = patient.invite;
  const pending = invite?.status === "pendente";
  const firstName = firstNameOf(patient.name);

  function issue(channel: "email" | "link") {
    create.mutate({ patientId: patient.id, channel }, { onSuccess: (r) => setEmailFailed(channel === "email" && !r.emailSent) });
  }

  let body: ReactNode;
  if (pending && invite) {
    const url = inviteUrl(invite.token);
    body = (
      <>
        {emailFailed && <Alert tone="warning">{EMAIL_FAILED}</Alert>}
        <p className="type-body-sm text-text-secondary">
          {invite.channel === "email" && patient.email && !emailFailed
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
            href={whatsappUrl(patient.phone, inviteShareText(patient, nutritionistName, invite.token))}
            target="_blank"
            rel="noreferrer"
            className={buttonClasses("secondary")}
          >
            <MessageCircle aria-hidden="true" className="size-4" />
            Enviar pelo WhatsApp
          </a>
        </div>
        {copyFailed && (
          <p role="alert" className="type-body-sm text-danger">
            Não foi possível copiar. Selecione o link acima e copie.
          </p>
        )}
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
        {create.isError && <Alert tone="danger">{errorMessage(create.error, "Não foi possível gerar o convite. Tente de novo.")}</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="primary" disabled={!patient.email || create.isPending} onClick={() => issue("email")}>
            {create.isPending && create.variables?.channel === "email" ? "Enviando…" : "Enviar por e-mail"}
          </Button>
          <Button variant="secondary" disabled={create.isPending} onClick={() => issue("link")}>
            {create.isPending && create.variables?.channel === "link" ? "Gerando…" : "Gerar link"}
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
