"use client";

import type { PixView } from "@nutrindo/api";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useCopy } from "@/components/ui/use-copy";
import { useSubscription } from "@/lib/billing/subscription";
import { fmtTime } from "@/lib/format";

/**
 * Pix da diferença: QR Code e copia e cola. Confere sozinho (a cada 5 s, até a validade). `onShown` avisa a
 * tela de pagamento, que mostra o resultado quando o pagamento for aprovado e a faixa mudar.
 */
export function PixPayment({
  pix,
  onShown,
  onExpired,
  onUseCard,
}: {
  pix: PixView;
  onShown: () => void;
  onExpired: () => void;
  onUseCard: () => void;
}) {
  const [pollLimitMs] = useState(() => Math.max(0, Date.parse(pix.expiresAt) - Date.now()) + 5000);
  useSubscription({ pollWhilePending: true, pollLimitMs, pollIntervalMs: 5000 });
  const [expired, setExpired] = useState(false);
  const [copied, copy, copyFailed] = useCopy();

  useEffect(() => onShown(), [onShown]);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(pix.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [pix.expiresAt]);

  if (expired) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="type-body text-text-secondary">
          Este Pix venceu. Se você já pagou, a faixa muda assim que o Mercado Pago confirmar. Se não, calcule de novo e gere outro.
        </p>
        <Button variant="primary" onClick={onExpired}>
          Calcular de novo
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem em base64 devolvida pelo Mercado Pago */}
      <img
        src={`data:image/png;base64,${pix.qrCodeBase64}`}
        alt="QR Code do Pix"
        width={200}
        height={200}
        className="size-[200px] rounded-sm border border-border"
      />
      <Field label="Pix copia e cola" htmlFor="pix-codigo">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input readOnly value={pix.qrCode} className="min-w-0 flex-1 type-body-sm" onFocus={(e) => e.currentTarget.select()} />
          <Button variant="secondary" onClick={() => copy(pix.qrCode)}>
            {copied ? "Copiado" : "Copiar código"}
          </Button>
          <span aria-live="polite" className="sr-only">
            {copied ? "Código Pix copiado" : ""}
          </span>
        </div>
      </Field>
      {copyFailed && (
        <p role="alert" className="type-body-sm text-danger">
          Não foi possível copiar. Selecione o código acima e copie.
        </p>
      )}
      <p className="type-body-sm text-text-secondary">
        Abra o app do seu banco, escolha Pix e leia o QR Code ou cole o código. Vale até {fmtTime(pix.expiresAt)}. Esta tela confere o
        pagamento sozinha.
      </p>
      <p className="flex items-center gap-2 type-body-sm text-text-secondary" aria-live="polite">
        <LoaderCircle aria-hidden="true" className="size-4 text-primary motion-safe:animate-spin" />
        Aguardando o pagamento…
      </p>
      <div>
        <Button variant="secondary" onClick={onUseCard}>
          Prefiro pagar com cartão
        </Button>
      </div>
    </div>
  );
}
