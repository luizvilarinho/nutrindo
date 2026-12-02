"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { emailSchema } from "@/lib/validation";
import { focusFirstError, TEXT_LINK, validate } from "./form-utils";

const schema = z.object({ email: emailSchema });

/** Pedido de redefinição de senha da nutricionista (envio simulado). */
export function RecoverForm() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sent, setSent] = useState(false);
  const errors = submitted ? validate(schema, { email }) : {};

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, { email });
    if (Object.keys(errs).length) {
      focusFirstError(errs, ["email"], "recuperar");
      return;
    }
    setSent(true);
  };

  if (sent) {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-primary-subtle text-primary">
          <MailCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2" role="status">
          <h1 className="type-h2">Confira seu e-mail</h1>
          <p className="type-body text-text-secondary">
            Se houver uma conta com este e-mail, enviamos um link para redefinir a senha.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Link href="/recuperar-acesso/nova-senha" className={buttonClasses("primary")}>
            Abrir link (simulação)
          </Link>
          <Link href="/entrar" className={buttonClasses("ghost")}>
            Voltar para entrar
          </Link>
        </div>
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
        <Button type="submit" variant="primary">
          Enviar link
        </Button>
      </form>
      <Link href="/entrar" className={TEXT_LINK}>
        Voltar para entrar
      </Link>
    </>
  );
}
