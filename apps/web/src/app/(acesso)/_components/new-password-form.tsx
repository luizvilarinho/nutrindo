"use client";

import { Link2Off } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { AuthSkeleton } from "./auth-skeleton";
import { focusFirstError, newPasswordSchema as schema, validate } from "./form-utils";

const ORDER = ["password", "confirmPassword"];

/** Nova senha a partir do link de recuperação (a sessão vem do `/auth/confirm`). */
export function NewPasswordForm() {
  const router = useRouter();
  const [session, setSession] = useState<"checking" | "ok" | "none">("checking");
  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const errors = submitted ? validate(schema, values) : {};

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
      setSaveError(
        error.code === "same_password" ? "A nova senha precisa ser diferente da atual." : "Não foi possível salvar a senha. Tente de novo.",
      );
      return;
    }
    router.push("/continuar");
  };

  if (session === "checking") return <AuthSkeleton />;

  if (session === "none") {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-peach-50 text-peach-700">
          <Link2Off aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="type-h2">Este link expirou ou já foi usado</h1>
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
