"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { signUpNutritionist } from "@/lib/mock/actions";
import { signUpSchema } from "@/lib/validation";
import { focusFirstError, TEXT_LINK, validate } from "./form-utils";

const ORDER = ["name", "email", "phone", "crnRegion", "crnNumber", "password", "confirmPassword", "acceptTerms"];
const REGIONS = Array.from({ length: 11 }, (_, i) => i + 1);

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

/** Cadastro da nutricionista com CRN. */
export function SignUpForm() {
  const router = useRouter();
  const [values, setValues] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const errors = submitted ? validate(signUpSchema, values) : {};

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => setValues((v) => ({ ...v, [key]: value }));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const parsed = signUpSchema.safeParse(values);
    if (!parsed.success) {
      focusFirstError(validate(signUpSchema, values), ORDER, "cadastro");
      return;
    }
    setSubmitting(true);
    const { name, email, phone, crnRegion, crnNumber } = parsed.data;
    signUpNutritionist({ name, email, phone, crnRegion, crnNumber });
    router.push("/inicio");
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Criar conta</h1>
        <p className="type-body-sm text-text-secondary">Para nutricionistas com registro ativo no CRN.</p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="Nome completo" htmlFor="cadastro-name" error={errors.name} required>
          <Input autoComplete="name" value={values.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="E-mail" htmlFor="cadastro-email" error={errors.email} required>
          <Input type="email" autoComplete="email" value={values.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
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
        <div className="flex flex-col gap-2">
          <label htmlFor="cadastro-acceptTerms" className="flex min-h-12 cursor-pointer items-start gap-4 py-2 type-body-sm text-text">
            <input
              id="cadastro-acceptTerms"
              type="checkbox"
              checked={values.acceptTerms}
              onChange={(e) => set("acceptTerms", e.target.checked)}
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? "cadastro-acceptTerms-error" : undefined}
              className="mt-1 size-4 shrink-0 accent-primary"
            />
            <span>
              Li e aceito os{" "}
              <a href="#" className="font-medium text-primary underline underline-offset-4">
                Termos de uso
              </a>{" "}
              e a{" "}
              <a href="#" className="font-medium text-primary underline underline-offset-4">
                Política de privacidade
              </a>
              .
            </span>
          </label>
          {errors.acceptTerms && (
            <p id="cadastro-acceptTerms-error" className="type-body-sm text-danger">
              {errors.acceptTerms}
            </p>
          )}
        </div>
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? "Criando conta…" : "Criar conta"}
        </Button>
        <p className="type-body-sm text-text-tertiary">Na demonstração, os pacientes de exemplo continuam na conta nova.</p>
      </form>
      <div className="flex flex-wrap items-center gap-x-2 border-t border-border pt-4 type-body-sm text-text-secondary">
        Já tem conta?
        <Link href="/entrar" className={TEXT_LINK}>
          Entrar
        </Link>
      </div>
    </>
  );
}
