"use client";

import { useRef, useState, type FormEvent } from "react";
import { errorMessage, isConflict } from "@/lib/api/errors";
import { fmtPhone, toISODate } from "@/lib/format";
import { fieldErrors, patientSchema, type PatientData, type PatientFormValues, type PatientInput } from "@nutrindo/core";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Checkbox, Field, Input, RadioGroup, Select } from "../ui/input";

type Props = {
  initial?: Partial<PatientData>;
  /** Mostra o grupo "Convite" (cadastro novo). */
  showInviteOptions?: boolean;
  onSubmit: (values: PatientInput) => void;
  onCancel: () => void;
  submitLabel: string;
  /** Gravando: botão desligado com "Salvando…". */
  pending?: boolean;
  /** Erro da gravação. E-mail repetido (CONFLICT) aparece no campo; o resto, no alerta. */
  error?: unknown;
};

const FIELD_ORDER = ["name", "email", "phone", "birthDate", "sex", "objective"];

/** Formulário de cadastro/edição do paciente com validação (`patientSchema`). */
export function PatientForm({ initial, showInviteOptions = false, onSubmit, onCancel, submitLabel, pending = false, error }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<PatientFormValues>({
    name: initial?.name ?? "",
    email: initial?.email ?? "",
    phone: initial?.phone ? fmtPhone(initial.phone) : "",
    birthDate: initial?.birthDate ?? "",
    sex: initial?.sex ?? "",
    objective: initial?.objective ?? "",
    remoteCare: initial?.remoteCare ?? false,
    // Sem e-mail, o padrão é não convidar (o convite por e-mail fica indisponível).
    inviteMode: showInviteOptions && initial?.email ? "email" : "nenhum",
  });
  const hasEmail = values.email.trim() !== "";
  const [submitted, setSubmitted] = useState(false);
  /** E-mail da última gravação: com CONFLICT, o erro fica no campo até o e-mail mudar. */
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const conflict = isConflict(error);
  const takenEmail = conflict ? sentEmail : null;

  function validate(v: PatientFormValues) {
    const result = patientSchema.safeParse(v);
    const errors = result.success ? {} : fieldErrors(result.error);
    if (!errors.email && takenEmail && v.email.trim().toLowerCase() === takenEmail) {
      errors.email = "Este e-mail já está no cadastro de outro paciente";
    }
    return { result, errors };
  }

  const { errors } = validate(values);
  const shown = submitted ? errors : {};

  function set<K extends keyof PatientFormValues>(key: K, value: PatientFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  /** Ao digitar o e-mail, o convite passa para "Enviar por e-mail"; ao apagar, volta para "Não convidar agora". */
  function setEmail(email: string) {
    setValues((v) => {
      const had = v.email.trim() !== "";
      const has = email.trim() !== "";
      let inviteMode = v.inviteMode;
      if (showInviteOptions && !had && has && inviteMode === "nenhum") inviteMode = "email";
      if (showInviteOptions && had && !has && inviteMode === "email") inviteMode = "nenhum";
      return { ...v, email, inviteMode };
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const { result, errors: errs } = validate(values);
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (pending) return;
    if (first || !result.success) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first ?? "name"}"]`)?.focus();
      return;
    }
    setSentEmail(values.email.trim().toLowerCase());
    onSubmit(result.data);
  }

  return (
    <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
      <Field label="Nome completo" required error={shown.name}>
        <Input name="name" autoComplete="off" value={values.name} onChange={(e) => set("name", e.target.value)} />
      </Field>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="E-mail" error={shown.email} hint={showInviteOptions ? "Usado para o convite e para entrar no Nutrindo" : undefined}>
          <Input name="email" type="email" inputMode="email" autoComplete="off" value={values.email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Telefone ou WhatsApp" error={shown.phone}>
          <Input name="phone" type="tel" inputMode="tel" placeholder="(11) 98765-4321" value={values.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Data de nascimento" error={shown.birthDate}>
          <Input name="birthDate" type="date" max={toISODate()} value={values.birthDate} onChange={(e) => set("birthDate", e.target.value)} />
        </Field>
        <Field label="Sexo" error={shown.sex} hint="Usado nas fórmulas de gasto energético">
          <Select name="sex" value={values.sex} onChange={(e) => set("sex", e.target.value as PatientFormValues["sex"])}>
            <option value="">Não informado</option>
            <option value="F">Feminino</option>
            <option value="M">Masculino</option>
          </Select>
        </Field>
      </div>
      <Field label="Objetivo" error={shown.objective} hint="Texto curto, como Emagrecimento ou Controle glicêmico">
        <Input name="objective" maxLength={120} value={values.objective} onChange={(e) => set("objective", e.target.value)} />
      </Field>
      <Checkbox
        name="remoteCare"
        checked={values.remoteCare}
        onChange={(e) => set("remoteCare", e.target.checked)}
        label="Atendo este paciente a distância"
        description="Por vídeo, telefone ou mensagem, fora do Nutrindo. No primeiro acesso, o paciente aceita o termo que o conselho exige."
      />
      {showInviteOptions && (
        <RadioGroup
          legend="Convite"
          name="inviteMode"
          value={values.inviteMode}
          onChange={(v) => set("inviteMode", v)}
          options={[
            {
              value: "email",
              label: "Enviar por e-mail agora",
              disabled: !hasEmail,
              description: hasEmail ? "O convite chega no e-mail do paciente e vale 30 dias." : "Informe o e-mail para enviar.",
            },
            { value: "link", label: "Gerar link para enviar depois", description: "Você copia o link ou manda pelo WhatsApp. Vale 30 dias (7 dias se o paciente não tiver e-mail)." },
            { value: "nenhum", label: "Não convidar agora" },
          ]}
        />
      )}
      {error != null && !conflict && <Alert tone="danger">{errorMessage(error, "Não foi possível salvar. Tente de novo.")}</Alert>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Salvando…" : showInviteOptions && values.inviteMode === "email" ? "Salvar e enviar convite" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
