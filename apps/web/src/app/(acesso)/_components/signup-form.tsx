"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { SELLER } from "@/lib/legal";
import { trackConversion } from "@/lib/analytics/conversion";
import { storedOrigin } from "@/lib/analytics/origin";
import { rememberNext, rememberSignupArea } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/client";
import { emailSchema, originLabel, passwordSchema, passwordsFilled, signUpSchema, TERMS_VERSION } from "@nutrindo/core";
import { CheckEmail } from "./check-email";
import { ConsentCheckbox } from "./consent-checkbox";
import { focusFirstError, sendErrorMessage, TEXT_LINK, validate, withNext } from "./form-utils";
import { GoogleButton } from "./google-button";
import { InAppNotice } from "./in-app-notice";

const ORDER = ["name", "email", "phone", "crnRegion", "crnNumber", "password", "confirmPassword", "acceptTerms"];
const REGIONS = Array.from({ length: 11 }, (_, i) => i + 1);

/** Cadastro de paciente: sem CRN e sem telefone. */
const patientSignUpSchema = z
  .object({
    name: z.string().trim().min(3, "Informe seu nome completo"),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, { error: "Para criar a conta, aceite os Termos de uso e a Política de privacidade" }),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], error: "As senhas não são iguais", when: passwordsFilled });

const EMPTY = {
  name: "",
  email: "",
  phone: "",
  crnRegion: "",
  crnNumber: "",
  password: "",
  confirmPassword: "",
  acceptTerms: false,
};

type Area = "nutritionist" | "patient";

const AREA_OPTIONS: { value: Area; label: string }[] = [
  { value: "nutritionist", label: "Nutricionista" },
  { value: "patient", label: "Paciente" },
];

/**
 * Aviso fixo do "confira seu e-mail", igual para qualquer e-mail (o Supabase não envia nada a quem já
 * tem conta, e a tela não revela quem tem). "Esqueci minha senha" pede o link de senha nova para o
 * e-mail digitado uma única vez, com a mesma resposta da tela de recuperar acesso. O erro é ignorado:
 * o Auth só devolve erro de envio (limite, envio bloqueado) para e-mail com conta, e mostrá-lo revelaria a conta.
 */
function ExistingAccountNotice({ email, next }: { email: string; next: string | null }) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const recover = async () => {
    setSending(true);
    await createClient().auth.resetPasswordForEmail(email);
    setSending(false);
    setSent(true);
  };

  return (
    <Alert tone="info" title="Já tem conta com este e-mail?">
      <div className="flex flex-col gap-2">
        <p>Nesse caso, nenhum código novo é enviado. Entre na sua conta ou crie uma senha nova.</p>
        <div className="flex flex-wrap items-center gap-x-4">
          <Link href={withNext("/entrar", next)} className={TEXT_LINK}>
            Entrar
          </Link>
          <button type="button" onClick={recover} disabled={sending || sent} className={TEXT_LINK}>
            {sending ? "Enviando…" : "Esqueci minha senha"}
          </button>
        </div>
        <p role="status">
          {sent && "Se houver uma conta com este e-mail, enviamos um link para criar uma senha nova. Ele vale por 15 minutos."}
        </p>
      </div>
    </Alert>
  );
}

/**
 * Aba inicial: `?papel=` manda; sem ele, quem vem de um convite (`next=/convite/...`) é paciente
 * e o resto abre como nutricionista.
 */
function initialArea(papel: string | null, next: string | null): Area {
  if (papel === "nutricionista") return "nutritionist";
  if (papel === "paciente") return "patient";
  return next?.startsWith("/convite/") ? "patient" : "nutritionist";
}

/** Cadastro aberto, com abas Nutricionista | Paciente; a de nutricionista acrescenta CRN e telefone. */
export function SignUpForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const [area, setArea] = useState<Area>(() => initialArea(searchParams.get("papel"), next));
  const isNutritionist = area === "nutritionist";
  const schema = isNutritionist ? signUpSchema : patientSignUpSchema;

  const [values, setValues] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const errors = submitted ? validate(schema, values) : {};

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setAuthError(null);
  };

  // Nome, e-mail e senha seguem para a outra aba; telefone e CRN, que só o nutricionista tem, são descartados,
  // e o aceite também, porque cada aba aceita textos diferentes.
  const changeArea = (value: Area) => {
    setArea(value);
    setValues((v) => ({ ...v, phone: "", crnRegion: "", crnNumber: "", acceptTerms: false }));
    setSubmitted(false);
    setAuthError(null);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ORDER, "cadastro");
      return;
    }
    const base = patientSignUpSchema.parse(values);
    const extra = isNutritionist ? signUpSchema.parse(values) : null;
    // A origem (UTMs) vai junto do cadastro: o link de confirmação pode abrir em outro navegador (o e-mail no
    // celular, ou fora do navegador do Instagram), e o onboarding lê dali quando este navegador não tem.
    const origin = extra ? storedOrigin() : null;
    const signup = extra
      ? {
          area: "nutritionist",
          phone: extra.phone,
          crnRegion: extra.crnRegion,
          crnNumber: extra.crnNumber,
          termsVersion: TERMS_VERSION,
          ...(origin ? { origin } : {}),
        }
      : { area: "patient", termsVersion: TERMS_VERSION };

    setSubmitting(true);
    rememberNext(next);
    const { data, error } = await createClient().auth.signUp({
      email: base.email,
      password: base.password,
      options: {
        emailRedirectTo: `${window.location.origin}/continuar`,
        data: { full_name: base.name, signup },
      },
    });
    setSubmitting(false);
    // Com confirmação automática ligada em algum provedor (como no Auth local), o Supabase responde
    // `user_already_exists` em vez de fingir o envio; a tela continua a mesma para não revelar a conta.
    if (error && error.code !== "user_already_exists") {
      setAuthError(
        error.code === "weak_password"
          ? "A senha precisa ter pelo menos 8 caracteres."
          : sendErrorMessage(error.code, `Não foi possível criar a conta. Tente de novo e, se continuar, escreva para ${SELLER.email}.`),
      );
      return;
    }
    // Só nutricionista (paciente entra por convite e fica fora do funil). E-mail já cadastrado volta sem
    // identidades e não conta (a tela é a mesma, e nada é revelado a quem preencheu).
    if (!error && extra && data.user?.identities?.length !== 0) {
      trackConversion({ name: "cadastro_enviado", props: { origem: originLabel(origin?.source) } });
    }
    // E-mail já cadastrado cai aqui também: o Supabase não revela nem envia nada, e a tela é a mesma (com o aviso fixo).
    setSentTo(base.email);
  };

  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        next={next}
        description={
          <>
            Para confirmar a conta, enviamos um link e um código para{" "}
            <span className="font-medium break-all text-text">{sentTo}</span>.
          </>
        }
        onResend={async () => {
          const { error } = await createClient().auth.resend({ type: "signup", email: sentTo });
          if (error) return sendErrorMessage(error.code, "Não foi possível enviar um novo código. Tente de novo.");
        }}
        onBack={() => {
          setSentTo(null);
          requestAnimationFrame(() => document.getElementById("cadastro-email")?.focus());
        }}
        notice={<ExistingAccountNotice email={sentTo} next={next} />}
      />
    );
  }

  return (
    <>
      <InAppNotice />
      <Segmented label="Tipo de conta" options={AREA_OPTIONS} value={area} onChange={changeArea} full />
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">{isNutritionist ? "Criar conta de nutricionista" : "Criar conta"}</h1>
        <p className="type-body-sm text-text-secondary">
          {isNutritionist ? "Para nutricionistas com registro ativo no CRN." : "Para ver seu plano e registrar as refeições."}
        </p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="Nome completo" htmlFor="cadastro-name" error={errors.name} required>
          <Input autoComplete="name" value={values.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field
          label="E-mail"
          htmlFor="cadastro-email"
          error={errors.email}
          hint={next?.startsWith("/convite/") ? "Use o mesmo e-mail em que você recebeu o convite." : undefined}
          required
        >
          <Input type="email" autoComplete="email" value={values.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        {isNutritionist && (
          <>
            <Field label="Telefone" htmlFor="cadastro-phone" error={errors.phone} hint="Aparece para seus pacientes como contato." required>
              <Input
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="(11) 98765-4321"
                value={values.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-4">
              <Field label="Região do CRN" htmlFor="cadastro-crnRegion" error={errors.crnRegion} required>
                <Select value={values.crnRegion} onChange={(e) => set("crnRegion", e.target.value)}>
                  <option value="">Escolha</option>
                  {REGIONS.map((r) => (
                    <option key={r} value={String(r)}>
                      CRN-{r}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Número do CRN" htmlFor="cadastro-crnNumber" error={errors.crnNumber} required>
                <Input inputMode="numeric" placeholder="12345" value={values.crnNumber} onChange={(e) => set("crnNumber", e.target.value)} />
              </Field>
            </div>
          </>
        )}
        <Field label="Senha" htmlFor="cadastro-password" error={errors.password} hint="Pelo menos 8 caracteres." required>
          <Input type="password" autoComplete="new-password" value={values.password} onChange={(e) => set("password", e.target.value)} />
        </Field>
        <Field label="Confirmar senha" htmlFor="cadastro-confirmPassword" error={errors.confirmPassword} required>
          <Input
            type="password"
            autoComplete="new-password"
            value={values.confirmPassword}
            onChange={(e) => set("confirmPassword", e.target.value)}
          />
        </Field>
        <ConsentCheckbox id="cadastro-acceptTerms" checked={values.acceptTerms} onChange={(v) => set("acceptTerms", v)} error={errors.acceptTerms}>
          {isNutritionist ? (
            <>
              Li e aceito os{" "}
              <a href="/termos-do-assinante" target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">
                Termos do assinante
              </a>{" "}
              e a{" "}
              <a href="/privacidade" target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">
                Política de privacidade
              </a>
              .
            </>
          ) : (
            <>
              Li e aceito os{" "}
              <a href="/termos" target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">
                Termos de uso
              </a>{" "}
              e a{" "}
              <a href="/privacidade" target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">
                Política de privacidade
              </a>
              , que explicam como meus dados de saúde são tratados (LGPD).
            </>
          )}
        </ConsentCheckbox>
        {/* Perto do botão: no celular, o topo do formulário fica fora da tela. */}
        {authError && <Alert tone="danger">{authError}</Alert>}
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? "Criando conta…" : "Criar conta"}
        </Button>
        <GoogleButton
          onBeforeRedirect={() => {
            rememberNext(next);
            rememberSignupArea(isNutritionist ? "nutritionist" : null);
          }}
        />
      </form>
      <div className="flex flex-wrap items-center gap-x-2 border-t border-border pt-4 type-body-sm text-text-secondary">
        Já tem conta?
        <Link href={withNext("/entrar", next)} className={TEXT_LINK}>
          Entrar
        </Link>
      </div>
    </>
  );
}
