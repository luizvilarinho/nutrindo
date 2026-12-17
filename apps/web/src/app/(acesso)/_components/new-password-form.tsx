"use client";

import { CircleCheck, Link2Off } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { AuthSkeleton } from "./auth-skeleton";
import { focusFirstError, newPasswordSchema as schema, validate } from "./form-utils";

const ORDER = ["password", "confirmPassword"];

/** Nova senha a partir do link de recuperação (a sessão vem do `/auth/confirm`). */
export function NewPasswordForm() {
  const [session, setSession] = useState<"checking" | "ok" | "none" | "saved">("checking");
  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const errors = submitted ? validate(schema, values) : {};
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Ao trocar de tela (senha salva ou link vencido no meio do caminho), o foco vai para o título.
  useEffect(() => {
    if (session === "saved" || session === "none") titleRef.current?.focus();
  }, [session]);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setSession(data.user ? "ok" : "none"));
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ORDER, "nova-senha");
      return;
    }
    setSaving(true);
    setSaveError(null);
    const { error } = await createClient().auth.updateUser({ password: values.password });
    if (error) {
      setSaving(false);
      // A sessão do link acabou durante o preenchimento: mostra a tela de link vencido, com o atalho para pedir outro.
      if (error.name === "AuthSessionMissingError" || error.code === "session_not_found" || error.code === "session_expired") {
        setSession("none");
        return;
      }
      setSaveError(
        error.code === "same_password" ? "A nova senha precisa ser diferente da atual." : "Não foi possível salvar a senha. Tente de novo.",
      );
      return;
    }
    setSession("saved");
  };

  if (session === "checking") return <AuthSkeleton />;

  if (session === "saved") {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-primary-subtle text-primary">
          <CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2" role="status">
          <h1 ref={titleRef} tabIndex={-1} className="type-h2 outline-none">
            Senha alterada
          </h1>
          <p className="type-body text-text-secondary">Pronto! Da próxima vez, entre com a senha nova.</p>
        </div>
        <Link href="/continuar" className={buttonClasses("primary")}>
          Continuar
        </Link>
      </>
    );
  }

  if (session === "none") {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-peach-50 text-peach-700">
          <Link2Off aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2">
          <h1 ref={titleRef} tabIndex={-1} className="type-h2 outline-none">
            Este link expirou ou já foi usado
          </h1>
          <p className="type-body text-text-secondary">Por segurança, o link vale por 15 minutos e só pode ser usado uma vez. Peça um novo para criar a senha.</p>
        </div>
        <Link href="/recuperar-acesso" className={buttonClasses("primary")}>
          Pedir novo link
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="type-h2">Criar nova senha</h1>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {saveError && <Alert tone="danger">{saveError}</Alert>}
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
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Salvando…" : "Salvar senha"}
        </Button>
      </form>
    </>
  );
}
