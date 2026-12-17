"use client";

import { Check, Copy, MessageCircle } from "lucide-react";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useCopy } from "@/components/ui/use-copy";
import { useInviteQueue } from "@/lib/api/invites";
import { useViewer } from "@/lib/api/viewer";
import { fmtNumber, fmtPhone } from "@/lib/format";
import { inviteUrl } from "@/lib/links";
import { inviteShareText, whatsappUrl } from "@/lib/whatsapp";

type Props = {
  /** Pacientes da fila, já com convite pendente. */
  patientIds: string[];
  open: boolean;
  onClose: () => void;
};

/** Fila de convites: um paciente por vez, com WhatsApp, copiar link e "Próximo". */
export function InviteQueueDialog({ patientIds, open, onClose }: Props) {
  const queue = useInviteQueue(open ? patientIds : []);
  const viewer = useViewer();
  const nutritionistName = viewer.data?.nutritionist?.name ?? "";
  const [index, setIndex] = useState(0);
  const [copied, copy, copyFailed] = useCopy();
  const total = patientIds.length;
  const current = Math.min(index, Math.max(total - 1, 0));
  const patient = total ? (queue.data?.find((r) => r.patientId === patientIds[current]) ?? null) : null;
  const token = patient?.token ?? null;
  const last = current >= total - 1;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Convidar pacientes"
      description="Cada link vale 30 dias depois de gerado (7 dias se o paciente não tem e-mail no cadastro). Mande pelo WhatsApp ou copie e envie como preferir."
      placement="bottom"
      footer={
        <>
          {current > 0 && (
            <Button variant="ghost" onClick={() => setIndex(current - 1)}>
              Anterior
            </Button>
          )}
          <Button variant="primary" onClick={() => (last ? onClose() : setIndex(current + 1))}>
            {last ? "Concluir" : "Próximo"}
          </Button>
        </>
      }
    >
      <p aria-live="polite" className="type-body-sm text-text-secondary tabular-nums">
        {fmtNumber(current + 1)} de {fmtNumber(total)}
      </p>
      {queue.isPending ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : queue.isError ? (
        <ErrorState compact onRetry={() => queue.refetch()} />
      ) : patient && token ? (
        <>
          <div className="flex min-w-0 flex-col">
            <span className="type-h4 break-words">{patient.name}</span>
            <span className="type-body-sm text-text-secondary tabular-nums">
              {patient.phone ? fmtPhone(patient.phone) : "Sem telefone no cadastro: escolha o contato no WhatsApp."}
            </span>
          </div>
          <Field label="Link do convite">
            <Input readOnly value={inviteUrl(token)} onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              href={whatsappUrl(patient.phone, inviteShareText(patient, nutritionistName, token))}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses("secondary")}
            >
              <MessageCircle aria-hidden="true" className="size-4" />
              Enviar pelo WhatsApp
            </a>
            <Button variant="secondary" onClick={() => copy(inviteUrl(token))}>
              {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
              {copied ? "Link copiado" : "Copiar link"}
            </Button>
          </div>
          {copyFailed && (
            <p role="alert" className="type-body-sm text-danger">
              Não foi possível copiar. Selecione o link acima e copie.
            </p>
          )}
        </>
      ) : (
        <p className="type-body-sm text-text-secondary">Este convite não está mais pendente.</p>
      )}
    </Dialog>
  );
}
