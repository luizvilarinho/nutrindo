"use client";

import { MailCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { otpCodeSchema } from "@nutrindo/core";

const RESEND_SECONDS = 60;

type Props = {
  email: string;
  /** Texto abaixo do título (o que foi enviado e para onde). */
  description: ReactNode;
  /** Pede um novo e-mail com link e código. Devolve a mensagem de erro, se o envio falhar. */
  onResend: () => Promise<string | void>;
  onBack: () => void;
  /** Caminho pedido antes de entrar, repassado ao `/continuar`. */
  next: string | null;
  /** Aviso fixo abaixo das instruções (o mesmo para qualquer e-mail). */
  notice?: ReactNode;
};

/**
 * "Confira seu e-mail": o mesmo e-mail traz o link e o código. Quem não consegue abrir o link
 * neste navegador digita o código aqui. Link e código são o mesmo acesso: usar um invalida o outro.
 */
export function CheckEmail({ email, description, onResend, onBack, next, notice }: Props) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resendAt, setResendAt] = useState(() => Date.now() + RESEND_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());
  const [resent, setResent] = useState(false);
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const titleRef = useRef<HTMLHeadingElement>(null);

  // A tela troca o formulário no mesmo lugar: volta ao topo e leva o foco ao título (leitor de tela).
  useEffect(() => {
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [remaining]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = otpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Digite todos os números do código.");
      return;
    }
    const token = parsed.data;
    setVerifying(true);
    setError(null);
    const { error: verifyError } = await createClient().auth.verifyOtp({ email, token, type: "email" });
    if (verifyError) {
      setVerifying(false);
      setError("Código incorreto ou vencido. Confira o último e-mail ou peça um novo código.");
      return;
    }
    router.push(next ? `/continuar?next=${encodeURIComponent(next)}` : "/continuar");
  };

  const resend = async () => {
    const t = Date.now();
    setNow(t);
    setResendAt(t + RESEND_SECONDS * 1000);
    setError(null);
    setCode("");
    setResent(false);
    const failure = await onResend();
    if (failure) setError(failure);
    else setResent(true);
  };

  return (
    <>
      <span className="grid size-12 place-items-center rounded-md bg-primary-subtle text-primary">
        <MailCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </span>
      <div className="flex flex-col gap-2">
        <h1 ref={titleRef} tabIndex={-1} className="type-h2 outline-none">
          Confira seu e-mail
        </h1>
        <p className="type-body text-text-secondary">{description}</p>
        <p className="type-body-sm text-text-secondary">
          Abra o link ou digite o código abaixo. Eles valem por 15 minutos e são o mesmo acesso: usar um invalida o outro.
        </p>
        <p className="type-body-sm text-text-secondary">Não chegou? Confira também a caixa de spam ou de promoções.</p>
        <p role="status" className="type-body-sm text-success">
          {resent ? "Enviamos um novo e-mail. Use o código mais recente." : ""}
        </p>
      </div>
      {notice}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Código do e-mail" htmlFor="codigo-token">
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={12}
            className="tabular-nums"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Button type="submit" variant="primary" disabled={verifying}>
          {verifying ? "Confirmando…" : "Confirmar código"}
        </Button>
      </form>
      <div className="flex flex-col gap-2">
        <Button variant="secondary" onClick={resend} disabled={remaining > 0}>
          {remaining > 0 ? `Enviar novo código em ${remaining} s` : "Enviar novo código"}
        </Button>
        <Button variant="ghost" onClick={onBack}>
          Usar outro e-mail
        </Button>
      </div>
    </>
  );
}
