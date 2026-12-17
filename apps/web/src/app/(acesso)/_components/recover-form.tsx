"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { emailSchema } from "@nutrindo/core";
import { focusFirstError, TEXT_LINK, validate } from "./form-utils";

const schema = z.object({ email: emailSchema });

/** Pedido de redefinição de senha. Mesma mensagem para qualquer e-mail (não revela quem tem conta). */
export function RecoverForm() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const errors = submitted ? validate(schema, { email }) : {};
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Ao trocar para "Confira seu e-mail": volta ao topo e leva o foco ao título (leitor de tela).
  useEffect(() => {
    if (!sent) return;
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, [sent]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, { email });
    if (Object.keys(errs).length) {
      focusFirstError(errs, ["email"], "recuperar");
      return;
    }
    setSubmitting(true);
    // O link do e-mail passa por /auth/confirm (type=recovery) e abre a tela de nova senha.
    await createClient().auth.resetPasswordForEmail(email.trim());
    setSubmitting(false);
    setSent(true);
  };

  if (sent) {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-primary-subtle text-primary">
          <MailCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2" role="status">
          <h1 ref={titleRef} tabIndex={-1} className="type-h2 outline-none">
            Confira seu e-mail
          </h1>
          <p className="type-body text-text-secondary">
            Se houver uma conta com <span className="font-medium break-all text-text">{email.trim()}</span>, enviamos um link para
            criar uma senha nova. Ele vale por 15 minutos.
          </p>
          <p className="type-body-sm text-text-secondary">Não chegou? Confira também a caixa de spam ou de promoções.</p>
        </div>
        <Link href="/entrar" className={buttonClasses("ghost")}>
          Voltar para entrar
        </Link>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Recuperar acesso</h1>
        <p className="type-body text-text-secondary">Informe o e-mail da sua conta. Enviamos um link para você criar uma senha nova.</p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="E-mail" htmlFor="recuperar-email" error={errors.email}>
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? "Enviando…" : "Enviar link"}
        </Button>
      </form>
      <Link href="/entrar" className={TEXT_LINK}>
        Voltar para entrar
      </Link>
    </>
  );
}
