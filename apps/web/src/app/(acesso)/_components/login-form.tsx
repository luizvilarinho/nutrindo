"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { maskEmail } from "@/lib/format";
import { rememberNext } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/client";
import { emailSchema } from "@nutrindo/core";
import { CheckEmail } from "./check-email";
import { focusFirstError, TEXT_LINK, validate, withNext } from "./form-utils";
import { GoogleButton } from "./google-button";
import { InAppNotice } from "./in-app-notice";

const passwordLoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe a senha"),
});
const linkSchema = z.object({ email: emailSchema });

const ORDER = ["email", "password"];

const URL_ERRORS: Record<string, string> = {
  link: "Este link expirou ou já foi usado. Peça um novo.",
  google: "Não foi possível entrar com o Google. Tente de novo.",
};

type AuthError = { message: string; unconfirmed?: boolean };

/** Entrada única dos dois papéis: e-mail e senha, link de acesso (com código) ou Google. */
export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const urlError = URL_ERRORS[searchParams.get("erro") ?? ""] ?? null;

  const [values, setValues] = useState({ email: "", password: "" });
  const [mode, setMode] = useState<"password" | "link" | null>(null);
  const [authError, setAuthError] = useState<AuthError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const errors = mode === "password" ? validate(passwordLoginSchema, values) : mode === "link" ? validate(linkSchema, values) : {};

  const set = (key: keyof typeof values, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setAuthError(null);
    setConfirmationSent(false);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setMode("password");
    const errs = validate(passwordLoginSchema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ORDER, "entrar");
      return;
    }
    setSubmitting(true);
    setAuthError(null);
    setConfirmationSent(false);
    rememberNext(null); // o next vai pela URL; não deixa sobrar um antigo
    const { error } = await createClient().auth.signInWithPassword({ email: values.email.trim(), password: values.password });
    if (error) {
      setSubmitting(false);
      if (error.code === "email_not_confirmed") {
        setAuthError({ message: "Confirme seu e-mail antes de entrar. Procure a mensagem que enviamos no cadastro.", unconfirmed: true });
      } else if (error.code === "invalid_credentials") {
        setAuthError({ message: "E-mail ou senha incorretos. Se preferir, receba um link de acesso." });
      } else {
        setAuthError({ message: "Não foi possível entrar. Tente de novo." });
      }
      return;
    }
    router.push(next ? `/continuar?next=${encodeURIComponent(next)}` : "/continuar");
  };

  const requestLink = async (email: string) => {
    rememberNext(next);
    // Mesmo resultado para qualquer e-mail: não revela quem tem conta e não cria conta.
    await createClient().auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  };

  const onRequestLink = async () => {
    setMode("link");
    const errs = validate(linkSchema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ORDER, "entrar");
      return;
    }
    setSubmitting(true);
    const email = values.email.trim();
    await requestLink(email);
    setSubmitting(false);
    setSentTo(email);
  };

  const resendConfirmation = async () => {
    await createClient().auth.resend({ type: "signup", email: values.email.trim() });
    setConfirmationSent(true);
  };

  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        next={next}
        description={
          <>
            Se este e-mail estiver cadastrado, enviamos um link de acesso e um código para{" "}
            <span className="font-medium break-all text-text">{maskEmail(sentTo)}</span>.
          </>
        }
        onResend={() => requestLink(sentTo)}
        onBack={() => {
          setSentTo(null);
          setMode(null);
        }}
      />
    );
  }

  return (
    <>
      <InAppNotice />
      <h1 className="type-h2">Entrar</h1>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {urlError && !authError && <Alert tone="danger">{urlError}</Alert>}
        {authError && (
          <Alert
            tone={confirmationSent ? "success" : "danger"}
            action={
              authError.unconfirmed && !confirmationSent ? (
                <Button size="sm" onClick={resendConfirmation}>
                  Reenviar confirmação
                </Button>
              ) : undefined
            }
          >
            {confirmationSent ? "Enviamos de novo o e-mail de confirmação. Abra o link ou use o código." : authError.message}
          </Alert>
        )}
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
          {submitting && mode === "password" ? "Entrando…" : "Entrar"}
        </Button>
        <Button onClick={onRequestLink} disabled={submitting}>
          {submitting && mode === "link" ? "Enviando…" : "Receber link de acesso"}
        </Button>
        <GoogleButton onBeforeRedirect={() => rememberNext(next)} />
      </form>
      <div className="flex flex-wrap items-center gap-x-2 border-t border-border pt-4 type-body-sm text-text-secondary">
        Ainda não tem conta?
        <Link href={withNext("/cadastro", next)} className={TEXT_LINK}>
          Criar conta
        </Link>
      </div>
    </>
  );
}
