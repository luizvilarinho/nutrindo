"use client";

import type { CardInput } from "@nutrindo/api";
import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";

// Carregado só no navegador (next/dynamic sem SSR). Leitura literal para o Next embutir a chave pública.
const PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY?.trim() ?? "";
if (PUBLIC_KEY) initMercadoPago(PUBLIC_KEY, { locale: "pt-BR" });

type CardFormData = Parameters<Parameters<typeof CardPayment>[0]["onSubmit"]>[0];

/**
 * Formulário seguro do Mercado Pago (Card Payment Brick). Os dados do cartão vão direto para o Mercado
 * Pago; o Nutrindo recebe só o token de uso único. Para um token novo, quem usa troca a `key`.
 * `payerEmail` só esconde o campo de e-mail: o servidor usa o e-mail da sessão.
 */
export function CardForm({
  amount,
  payerEmail,
  submitLabel,
  onSubmit,
}: {
  amount: number;
  payerEmail: string;
  submitLabel: string;
  onSubmit: (card: CardInput) => Promise<void>;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const submitRef = useRef(onSubmit);
  useEffect(() => {
    submitRef.current = onSubmit;
  });

  // O Brick é recriado quando muda a identidade destas props: objetos memorizados e callbacks estáveis.
  const initialization = useMemo(() => ({ amount, payer: { email: payerEmail } }), [amount, payerEmail]);
  const customization = useMemo(
    () => ({
      paymentMethods: { minInstallments: 1, maxInstallments: 1, types: { excluded: ["debit_card" as const, "prepaid_card" as const] } },
      visual: {
        hideFormTitle: true,
        texts: { formSubmit: submitLabel },
        style: { theme: "default", customVariables: { baseColor: "#3D7357" } },
      },
    }),
    [submitLabel],
  );
  const handleSubmit = useCallback(
    (data: CardFormData) =>
      submitRef.current({
        token: data.token,
        paymentMethodId: data.payment_method_id,
        issuerId: data.issuer_id || null,
        identification: {
          type: data.payer.identification?.type === "CNPJ" ? "CNPJ" : "CPF",
          number: data.payer.identification?.number ?? "",
        },
      }),
    [],
  );
  const handleReady = useCallback(() => setReady(true), []);
  // Só o erro crítico impede o formulário (os outros o próprio Brick mostra). Sem registrar: pode trazer dados do formulário.
  const handleError = useCallback((error: { type: string }) => {
    if (error.type === "critical") setFailed(true);
  }, []);

  if (failed) return <Alert tone="danger">Não foi possível carregar o formulário do cartão. Recarregue a página.</Alert>;

  return (
    <div className="flex flex-col gap-4">
      {!ready && <Skeleton className="h-[420px] w-full" />}
      <CardPayment
        initialization={initialization}
        customization={customization}
        locale="pt-BR"
        onSubmit={handleSubmit}
        onReady={handleReady}
        onError={handleError}
      />
      <p className="type-body-sm text-text-secondary">
        Os dados do cartão vão direto para o Mercado Pago, em ambiente seguro. O Nutrindo não vê nem guarda o número do cartão.
      </p>
    </div>
  );
}
