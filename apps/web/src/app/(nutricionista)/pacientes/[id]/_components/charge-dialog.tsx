"use client";

import { Check, Copy, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { useCopy } from "@/components/ui/use-copy";
import { useCreateCharge } from "@/lib/api/care";
import { errorCode, errorMessage } from "@/lib/api/errors";
import { usePixSettings } from "@/lib/api/pix";
import { useViewer } from "@/lib/api/viewer";
import { fmtDateFull } from "@/lib/format";
import { payUrl, pixSetupHref } from "@/lib/links";
import { displayPixKey, pixKeyTypeLabel } from "@/lib/pix";
import { chargeShareText, whatsappUrl } from "@/lib/whatsapp";
import { centsInput, chargeAmountSchema, fmtCents, newId, parseCents, type CarePackage, type Patient } from "@nutrindo/core";
import type { OpenCharge } from "./care-package-card";

type Props = {
  patient: Pick<Patient, "id" | "name" | "phone">;
  pkg: CarePackage;
  /** O nutricionista já cadastrou a chave Pix. */
  hasPixKey: boolean;
  /** Link desta contratação que ainda vale. */
  openCharge: OpenCharge | undefined;
  onClose: () => void;
};

/** Gera o link de pagamento por Pix e abre o WhatsApp com a mensagem pronta. */
export function ChargeDialog({ patient, pkg, hasPixKey, openCharge, onClose }: Props) {
  const viewer = useViewer();
  const create = useCreateCharge();
  const pix = usePixSettings().data?.pix;
  const [id] = useState(newId);
  const [amount, setAmount] = useState(() => centsInput(pkg.dueCents));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [copied, copy, copyFailed] = useCopy();

  const needsKey = !hasPixKey || errorCode(create.error) === "PRECONDITION_FAILED";
  const link = create.data ? payUrl(create.data.token) : null;

  const messageUrl = (charge: NonNullable<typeof create.data>) =>
    whatsappUrl(patient.phone, chargeShareText(patient, viewer.data?.nutritionist?.name ?? "", charge));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (create.isPending) return;
    const parsed = chargeAmountSchema.safeParse(parseCents(amount));
    if (!parsed.success) {
      setAmountError(parsed.error.issues[0]?.message ?? null);
      document.getElementById("charge-amount")?.focus();
      return;
    }
    // A aba abre já no clique (senão o navegador bloqueia) e recebe o endereço quando o link existir.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    create.mutate(
      { id, patientId: patient.id, packageId: pkg.id, amountCents: parsed.data },
      {
        onSuccess: (charge) => {
          if (tab) tab.location.href = messageUrl(charge);
        },
        onError: () => tab?.close(),
      },
    );
  }

  // Um único <Dialog> nos três passos: trocar de diálogo fecharia o modal.
  const step = link ? "pronta" : needsKey ? "sem-chave" : "valor";
  return (
    <Dialog
      open
      onClose={onClose}
      placement="bottom"
      title={step === "pronta" ? "Cobrança pronta" : step === "sem-chave" ? "Cadastre sua chave Pix" : "Cobrar no WhatsApp"}
      description={
        step === "pronta"
          ? "Se o WhatsApp não abriu, use os botões abaixo."
          : step === "sem-chave"
            ? "Para cobrar pelo WhatsApp, informe a chave que recebe os seus pagamentos. Você pode trocar quando quiser."
            : pkg.description
      }
      footer={
        step === "pronta" ? undefined : step === "sem-chave" ? (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Link href={pixSetupHref(patient.id)} className={buttonClasses("primary")}>
              Cadastrar chave Pix
            </Link>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" type="submit" form="charge-form" disabled={create.isPending}>
              <MessageCircle aria-hidden="true" className="size-4" />
              {create.isPending ? "Gerando…" : "Abrir WhatsApp"}
            </Button>
          </>
        )
      }
    >
      {step === "pronta" && link && create.data && (
        <div className="flex flex-col gap-2">
          <a href={messageUrl(create.data)} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary")}>
            <MessageCircle aria-hidden="true" className="size-4" />
            Abrir WhatsApp
          </a>
          <Button onClick={() => copy(link)}>
            {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
            {copied ? "Link copiado" : "Copiar link"}
          </Button>
          <span aria-live="polite" className="sr-only">
            {copied ? "Link copiado" : ""}
          </span>
          {copyFailed && (
            <Field label="Link de pagamento" htmlFor="charge-link" error="Não foi possível copiar. Selecione o link e copie.">
              <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            </Field>
          )}
        </div>
      )}
      {step === "valor" && (
        <form id="charge-form" noValidate className="flex flex-col gap-4" onSubmit={submit}>
          <Field label="Valor (R$)" htmlFor="charge-amount" required error={amountError} hint={`Falta receber ${fmtCents(pkg.dueCents)}.`}>
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setAmountError(null);
              }}
            />
          </Field>
          <p className="type-body-sm text-text">
            O paciente recebe um link com o código Pix. O dinheiro cai direto na sua conta: quando receber, registre o pagamento aqui.
          </p>
          <p className="type-body-sm break-words text-text">
            {pix && (
              <>
                Chave que recebe ({pixKeyTypeLabel(pix.keyType)}): <span className="font-medium">{displayPixKey(pix)}</span>.{" "}
              </>
            )}
            <Link href={pixSetupHref(patient.id)} className="font-medium text-primary underline-offset-2 hover:underline">
              Alterar chave
            </Link>
          </p>
          {openCharge && (
            <p className="type-body-sm text-text">
              O link de {fmtCents(openCharge.amountCents)} gerado em {fmtDateFull(openCharge.createdAt)} deixa de valer quando você gerar outro.
            </p>
          )}
          {!patient.phone && <p className="type-body-sm text-text-tertiary">Sem telefone cadastrado. Escolha o contato no WhatsApp.</p>}
          {create.isError && <Alert tone="danger">{errorMessage(create.error, "Não foi possível salvar. Tente de novo.")}</Alert>}
        </form>
      )}
    </Dialog>
  );
}
