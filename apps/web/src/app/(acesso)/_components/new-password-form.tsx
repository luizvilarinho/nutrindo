"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { focusFirstError, newPasswordSchema as schema, validate } from "./form-utils";

const ORDER = ["password", "confirmPassword"];

/** Nova senha a partir do link de recuperação (simulado: não há senha guardada no mock). */
export function NewPasswordForm() {
  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const errors = submitted ? validate(schema, values) : {};

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ORDER, "nova-senha");
      return;
    }
    setSaved(true);
  };

  if (saved) {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-success-bg text-success">
          <CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2" role="status">
          <h1 className="type-h2">Senha alterada</h1>
          <p className="type-body text-text-secondary">Use a nova senha na próxima vez que entrar.</p>
        </div>
        <Link href="/entrar" className={buttonClasses("primary")}>
          Entrar
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="type-h2">Criar nova senha</h1>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="Nova senha" htmlFor="nova-senha-password" error={errors.password} hint="Pelo menos 8 caracteres.">
          <Input
            type="password"
            autoComplete="new-password"
            value={values.password}
            onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
          />
        </Field>
        <Field label="Confirmar nova senha" htmlFor="nova-senha-confirmPassword" error={errors.confirmPassword}>
          <Input
            type="password"
            autoComplete="new-password"
            value={values.confirmPassword}
            onChange={(e) => setValues((v) => ({ ...v, confirmPassword: e.target.value }))}
          />
        </Field>
        <Button type="submit" variant="primary">
          Salvar senha
        </Button>
      </form>
    </>
  );
}
