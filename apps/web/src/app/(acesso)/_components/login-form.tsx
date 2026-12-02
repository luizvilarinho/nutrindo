"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { signInNutritionist } from "@/lib/mock/actions";
import { useDb, useHydrated } from "@/lib/mock/store";
import { emailSchema } from "@/lib/validation";
import { focusFirstError, TEXT_LINK, validate } from "./form-utils";

const schema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe a senha"),
});

const ORDER = ["email", "password"];

/** Login da nutricionista com e-mail e senha. */
export function LoginForm() {
  const router = useRouter();
  const hydrated = useHydrated();
  const db = useDb();
  const [values, setValues] = useState({ email: "", password: "" });
  const [submitted, setSubmitted] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const errors = submitted ? validate(schema, values) : {};

  const set = (key: keyof typeof values, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setAuthError(null);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ORDER, "entrar");
      return;
    }
    setSubmitting(true);
    const result = signInNutritionist(values.email, values.password);
    if (!result.ok) {
      setSubmitting(false);
      setAuthError(result.error);
      return;
    }
    router.push("/inicio");
  };

  return (
    <>
      <h1 className="type-h2">Entrar</h1>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {authError && <Alert tone="danger">{authError}</Alert>}
        <Field label="E-mail" htmlFor="entrar-email" error={errors.email}>
          <Input type="email" autoComplete="email" value={values.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Senha" htmlFor="entrar-password" error={errors.password}>
          <Input type="password" autoComplete="current-password" value={values.password} onChange={(e) => set("password", e.target.value)} />
        </Field>
        <Link href="/recuperar-acesso" className={TEXT_LINK}>
          Esqueci minha senha
        </Link>
        <Button type="submit" variant="primary" disabled={submitting} className="mt-2">
          {submitting ? "Entrando…" : "Entrar"}
        </Button>
        <Link href="/cadastro" className={buttonClasses("secondary")}>
          Criar conta
        </Link>
      </form>
      {hydrated && db.nutritionist.email && (
        <p className="type-body-sm text-text-tertiary">
          Demonstração: use <span className="font-medium break-all text-text-secondary">{db.nutritionist.email}</span> e qualquer senha com 8 ou
          mais caracteres.
        </p>
      )}
      <div className="border-t border-border pt-4">
        <Link href="/entrar/paciente" className={TEXT_LINK}>
          É paciente? Entre com o link enviado por e-mail
        </Link>
      </div>
    </>
  );
}
