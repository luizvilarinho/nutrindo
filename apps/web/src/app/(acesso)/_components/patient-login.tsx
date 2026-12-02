"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { maskEmail } from "@/lib/format";
import { requestMagicLink, resolveMagicToken, signInPatient } from "@/lib/mock/actions";
import { getPatient } from "@/lib/mock/selectors";
import { getDb, useDb, useHydrated } from "@/lib/mock/store";
import { emailSchema } from "@/lib/validation";
import { focusFirstError, TEXT_LINK, validate } from "./form-utils";

const RESEND_SECONDS = 30;
const DEMO_PATIENT_ID = "p-marina";

const linkSchema = z.object({ email: emailSchema });
const passwordLoginSchema = z.object({ email: emailSchema, password: z.string().min(1, "Informe a senha") });

/** Entrada do paciente: pede o link mágico por e-mail ou, se preferir, entra com senha. */
export function PatientLogin() {
  const router = useRouter();
  const hydrated = useHydrated();
  const db = useDb();
  const [values, setValues] = useState({ email: "", password: "" });
  const [withPassword, setWithPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ email: string; token: string | null } | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const [resent, setResent] = useState(false);
  const schema = withPassword ? passwordLoginSchema : linkSchema;
  const errors = submitted ? validate(schema, values) : {};
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [remaining]);

  const set = (key: keyof typeof values, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setAuthError(null);
  };

  const startCountdown = () => {
    const t = Date.now();
    setNow(t);
    setResendAt(t + RESEND_SECONDS * 1000);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ["email", "password"], "paciente");
      return;
    }
    const token = requestMagicLink(values.email);
    if (withPassword) {
      const resolved = token ? resolveMagicToken(token) : null;
      const patient = resolved ? getPatient(getDb(), resolved.patientId) : null;
      if (!resolved || !patient?.hasPassword || values.password.length < 8) {
        setAuthError("E-mail ou senha incorretos. Se ainda não criou uma senha, entre pelo link.");
        return;
      }
      // Sem o aceite, a sessão só abre ao concluir o convite.
      if (resolved.needsConsent) {
        if (resolved.inviteToken) router.push(`/convite/${resolved.inviteToken}`);
        else setAuthError("Falta sua autorização para entrar. Peça um novo convite a quem acompanha você.");
        return;
      }
      signInPatient(patient.id);
      router.push("/p/hoje");
      return;
    }
    setSent({ email: values.email.trim(), token });
    setResent(false);
    startCountdown();
  };

  const resend = () => {
    if (!sent) return;
    setSent({ ...sent, token: requestMagicLink(sent.email) });
    setResent(true);
    startCountdown();
  };

  if (sent) {
    return (
      <>
        <span className="grid size-12 place-items-center rounded-md bg-primary-subtle text-primary">
          <MailCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="type-h2">Confira seu e-mail</h1>
          <p className="type-body text-text-secondary">
            Se este e-mail estiver cadastrado, enviamos um link para <span className="font-medium break-all text-text">{maskEmail(sent.email)}</span>.
            Ele vale por 15 minutos e só pode ser usado uma vez.
          </p>
          <p role="status" className="type-body-sm text-success">
            {resent ? "Link reenviado." : ""}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {sent.token && (
            <Link href={`/link/${sent.token}`} className={buttonClasses("primary")}>
              Abrir link (simulação)
            </Link>
          )}
          <Button variant="secondary" onClick={resend} disabled={remaining > 0}>
            {remaining > 0 ? `Reenviar em ${remaining} s` : "Reenviar link"}
          </Button>
          <Button variant="ghost" onClick={() => setSent(null)}>
            Usar outro e-mail
          </Button>
        </div>
      </>
    );
  }

  const demoPatient = hydrated ? getPatient(db, DEMO_PATIENT_ID) : null;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Entrar no Nutrindo</h1>
        <p className="type-body text-text-secondary">
          {withPassword ? "Entre com o e-mail e a senha que você criou." : "Você recebe um link no e-mail. Não precisa de senha."}
        </p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {authError && <Alert tone="danger">{authError}</Alert>}
        <Field label="E-mail" htmlFor="paciente-email" error={errors.email}>
          <Input type="email" autoComplete="email" value={values.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        {withPassword && (
          <Field label="Senha" htmlFor="paciente-password" error={errors.password}>
            <Input type="password" autoComplete="current-password" value={values.password} onChange={(e) => set("password", e.target.value)} />
          </Field>
        )}
        <Button type="submit" variant="primary">
          {withPassword ? "Entrar" : "Enviar link"}
        </Button>
        <button
          type="button"
          className={TEXT_LINK}
          onClick={() => {
            setWithPassword((w) => !w);
            setAuthError(null);
            setValues((v) => ({ ...v, password: "" }));
          }}
        >
          {withPassword ? "Prefiro receber o link por e-mail" : "Prefiro entrar com senha"}
        </button>
      </form>
      {demoPatient?.email && (
        <p className="type-body-sm text-text-tertiary">
          Demonstração: use <span className="font-medium break-all text-text-secondary">{demoPatient.email}</span>. Com senha, vale qualquer uma com 8 ou mais
          caracteres.
        </p>
      )}
      <div className="border-t border-border pt-4">
        <Link href="/entrar" className={TEXT_LINK}>
          É nutricionista? Entre com e-mail e senha
        </Link>
      </div>
    </>
  );
}
