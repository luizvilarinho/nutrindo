"use client";

import { Check, Copy } from "lucide-react";
import { QrCode } from "@/components/domain/qr-code";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Field, Input } from "@/components/ui/input";
import { useCopy } from "@/components/ui/use-copy";
import { usePublicCharge } from "@/lib/api/care";
import { fmtCents } from "@nutrindo/core";
import { AuthSkeleton } from "../../../_components/auth-skeleton";

/** Cobrança por Pix que o paciente abre pelo link, sem entrar: copiar o código ou ler o QR Code. */
export function PayView({ token }: { token: string }) {
  const query = usePublicCharge(token);
  const [copied, copy, copyFailed] = useCopy();

  if (query.isPending) return <AuthSkeleton />;
  if (query.isError) return <ErrorState compact onRetry={() => query.refetch()} />;
  const charge = query.data;

  if (charge.state === "invalido") {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Este link não está mais disponível</h1>
        <p className="type-body text-text-secondary">Se você ainda precisa pagar, peça um novo link a quem acompanha você.</p>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="flex flex-col [overflow-wrap:anywhere]">
          <span className="type-body text-text-secondary">Pagamento para </span>
          <span className="type-h2">{charge.nutritionistName}</span>
        </h1>
        <p className="type-body [overflow-wrap:anywhere] text-text-secondary">{charge.description}</p>
        <p className="type-h3 tabular-nums">{fmtCents(charge.amountCents)}</p>
      </div>
      <div className="flex flex-col gap-2">
        <Button variant="primary" className="w-full" onClick={() => copy(charge.code)}>
          {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
          {copied ? "Código copiado" : "Copiar código Pix"}
        </Button>
        <span aria-live="polite" className="sr-only">
          {copied ? "Código copiado" : ""}
        </span>
        <p className="type-body-sm text-text-secondary">Abra o app do seu banco, escolha Pix copia e cola e cole o código.</p>
      </div>
      <div className="flex flex-col gap-2">
        <Field label="Código Pix" htmlFor="codigo-pix">
          <Input readOnly value={charge.code} onFocus={(e) => e.currentTarget.select()} />
        </Field>
        {copyFailed && (
          <p role="alert" className="type-body-sm text-danger">
            Não foi possível copiar. Selecione o código acima e copie.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <p className="type-body-sm text-text-secondary">Ou leia o QR Code com o app do banco em outro aparelho.</p>
        <QrCode value={charge.code} label="QR Code do Pix" className="w-full max-w-[240px] self-center rounded-sm border border-border" />
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-4 type-body-sm text-text-secondary">
        <p className="[overflow-wrap:anywhere]">
          O pagamento vai direto para quem atende você. No app do banco, confira se quem recebe é{" "}
          <strong className="font-semibold text-text">{charge.holderName}</strong>.
        </p>
        <p>Já pagou? Envie o comprovante na conversa do WhatsApp. Não precisa pagar de novo se esta página continuar aberta.</p>
      </div>
    </>
  );
}
