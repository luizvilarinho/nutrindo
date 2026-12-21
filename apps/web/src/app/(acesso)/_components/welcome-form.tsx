"use client";

import { crnSchema, requiredPhoneSchema, TERMS_VERSION, type AppArea } from "@nutrindo/core";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, RadioGroup, Select } from "@/components/ui/input";
import { errorMessage } from "@/lib/api/errors";
import { useCompleteOnboarding, useViewer } from "@/lib/api/viewer";
import { storedOrigin } from "@/lib/analytics/origin";
import { rememberedSignupArea, rememberSignupArea } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/client";
import { AuthSkeleton } from "./auth-skeleton";
import { ConsentCheckbox } from "./consent-checkbox";
import { focusFirstError, validate } from "./form-utils";

const ORDER = ["name", "phone", "crnRegion", "crnNumber", "acceptTerms"];
const REGIONS = Array.from({ length: 11 }, (_, i) => i + 1);

const patientSchema = z.object({
  name: z.string().trim().min(3, "Informe seu nome completo"),
  acceptTerms: z.literal(true, { error: "Para continuar, aceite os Termos de uso e a Política de privacidade" }),
});
const nutritionistSchema = patientSchema
  .extend({
    phone: requiredPhoneSchema,
    acceptTerms: z.literal(true, { error: "Para continuar, aceite os Termos do assinante e a Política de privacidade" }),
  })
  .extend(crnSchema.shape);

/** Primeira entrada sem perfil (Google ou conta criada fora do cadastro): papel, nome, aceite e, se nutricionista, CRN. */
export function WelcomeForm() {
  const router = useRouter();
  const viewer = useViewer();
  const onboarding = useCompleteOnboarding();
  const [area, setArea] = useState<AppArea>("patient");
  const [values, setValues] = useState({ name: "", phone: "", crnRegion: "", crnNumber: "", acceptTerms: false });
  const [submitted, setSubmitted] = useState(false);
  const schema = area === "nutritionist" ? nutritionistSchema : patientSchema;
  const errors = submitted ? validate(schema, values) : {};
  const hasProfile = Boolean(viewer.data?.profile);

  useEffect(() => {
    if (hasProfile) router.replace("/continuar");
  }, [hasProfile, router]);

  // Nome do Google e papel escolhido no cadastro antes de ir para o Google.
  useEffect(() => {
    void createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (rememberedSignupArea() === "nutritionist") setArea("nutritionist");
        const meta = data.user?.user_metadata;
        const name = typeof meta?.full_name === "string" ? meta.full_name : typeof meta?.name === "string" ? meta.name : "";
        if (name) setValues((v) => (v.name ? v : { ...v, name }));
      });
  }, []);

  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => setValues((v) => ({ ...v, [key]: value }));

  // Cada papel aceita textos diferentes: trocar de papel desmarca o aceite.
  const changeArea = (value: AppArea) => {
    setArea(value);
    set("acceptTerms", false);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(schema, values);
    if (Object.keys(errs).length) {
      focusFirstError(errs, ORDER, "boas-vindas");
      return;
    }
    const base = patientSchema.parse(values);
    const extra = area === "nutritionist" ? nutritionistSchema.parse(values) : null;
    onboarding.mutate(
      {
        area,
        fullName: base.name,
        termsVersion: TERMS_VERSION,
        ...(extra ? { phone: extra.phone, crnRegion: extra.crnRegion, crnNumber: extra.crnNumber, origin: storedOrigin() } : {}),
      },
      {
        onSuccess: () => {
          rememberSignupArea(null);
          router.replace("/continuar");
        },
      },
    );
  };

  if (viewer.isPending || hasProfile) return <AuthSkeleton />;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-h2">Boas-vindas ao Nutrindo</h1>
        <p className="type-body text-text-secondary">Falta pouco: conte como você vai usar o Nutrindo.</p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {onboarding.isError && <Alert tone="danger">{errorMessage(onboarding.error, "Não foi possível salvar. Tente de novo.")}</Alert>}
        <RadioGroup
          legend="Você é"
          name="boas-vindas-area"
          value={area}
          onChange={changeArea}
          options={[
            { value: "patient", label: "Paciente", description: "Vou ver meu plano e registrar as refeições." },
            { value: "nutritionist", label: "Nutricionista", description: "Vou montar planos e acompanhar pacientes." },
          ]}
        />
        <Field label="Nome completo" htmlFor="boas-vindas-name" error={errors.name} required>
          <Input autoComplete="name" value={values.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        {area === "nutritionist" && (
          <>
            <Field label="Telefone" htmlFor="boas-vindas-phone" error={errors.phone} hint="Aparece para seus pacientes como contato." required>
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
              <Field label="Região do CRN" htmlFor="boas-vindas-crnRegion" error={errors.crnRegion} required>
                <Select value={values.crnRegion} onChange={(e) => set("crnRegion", e.target.value)}>
                  <option value="">Escolha</option>
                  {REGIONS.map((r) => (
                    <option key={r} value={String(r)}>
                      CRN-{r}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Número do CRN" htmlFor="boas-vindas-crnNumber" error={errors.crnNumber} required>
                <Input inputMode="numeric" placeholder="12345" value={values.crnNumber} onChange={(e) => set("crnNumber", e.target.value)} />
              </Field>
            </div>
          </>
        )}
        <ConsentCheckbox id="boas-vindas-acceptTerms" checked={values.acceptTerms} onChange={(v) => set("acceptTerms", v)} error={errors.acceptTerms}>
          {area === "nutritionist" ? (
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
        <Button type="submit" variant="primary" disabled={onboarding.isPending}>
          {onboarding.isPending ? "Salvando…" : "Continuar"}
        </Button>
      </form>
    </>
  );
}
