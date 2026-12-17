"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { rememberNext } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/client";
import { emailSchema } from "@nutrindo/core";
import { CheckEmail } from "./check-email";
import { focusFirstError, sendErrorMessage, TEXT_LINK, validate, withNext } from "./form-utils";
import { GoogleButton } from "./google-button";
import { InAppNotice } from "./in-app-notice";

const passwordLoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe a senha"),
});
const linkSchema = z.object({ email: emailSchema });

const ORDER = ["email", "password"];

const URL_ERRORS: Record<string, string> = {
  link: "Este link expirou ou já foi usado. Peça um novo: para entrar, use “Receber link de acesso”; para criar uma senha nova, “Esqueci minha senha”.",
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
  const [resending, setResending] = useState(false);
  // "link": link de acesso pedido aqui; "signup": e-mail de confirmação do cadastro reenviado.
  const [sentTo, setSentTo] = useState<{ email: string; kind: "link" | "signup" } | null>(null);
  const errors = mode === "password" ? validate(passwordLoginSchema, values) : mode === "link" ? validate(linkSchema, values) : {};

  const set = (key: keyof typeof values, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setAuthError(null);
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
    setSentTo({ email, kind: "link" });
  };

  const resendSignup = async (email: string) => {
    rememberNext(next);
    const { error } = await createClient().auth.resend({ type: "signup", email });
    if (error) return sendErrorMessage(error.code, "Não foi possível enviar o e-mail de confirmação. Tente de novo.");
  };

  // O reenvio leva à mesma tela do código: quem não consegue abrir o link neste aparelho digita o código.
  const resendConfirmation = async () => {
    const email = values.email.trim();
    setResending(true);
    const failure = await resendSignup(email);
    setResending(false);
    if (failure) {
      setAuthError({ message: failure });
      return;
    }
    setAuthError(null);
    setSentTo({ email, kind: "signup" });
  };

  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo.email}
        next={next}
        description={
          sentTo.kind === "signup" ? (
            <>
              Enviamos de novo o e-mail de confirmação, com um link e um código, para{" "}
              <span className="font-medium break-all text-text">{sentTo.email}</span>.
            </>
          ) : (
            <>
              Se este e-mail estiver cadastrado, enviamos um link de acesso e um código para{" "}
              <span className="font-medium break-all text-text">{sentTo.email}</span>.
            </>
          )
        }
        onResend={() => (sentTo.kind === "signup" ? resendSignup(sentTo.email) : requestLink(sentTo.email))}
        onBack={() => {
          setSentTo(null);
          setMode(null);
          requestAnimationFrame(() => document.getElementById("entrar-email")?.focus());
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
            tone="danger"
            action={
              authError.unconfirmed ? (
                <Button size="sm" onClick={resendConfirmation} disabled={resending}>
                  Reenviar confirmação
                </Button>
              ) : undefined
            }
          >
            {authError.message}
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
