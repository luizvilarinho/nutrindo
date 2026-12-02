"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { setPatientPassword } from "@/lib/mock/actions";
import { passwordSchema } from "@/lib/validation";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  patientId: string;
  /** true = já tem senha (alterar). */
  hasPassword: boolean;
};

const FORM_ID = "senha-paciente";

/** Criar ou alterar a senha opcional do paciente. */
export function PasswordDialog({ open, onClose, onSaved, patientId, hasPassword }: Props) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [submitted, setSubmitted] = useState(false);

  const validate = (pw: string, cf: string) => {
    const next: { password?: string; confirm?: string } = {};
    const parsed = passwordSchema.safeParse(pw);
    if (!parsed.success) next.password = parsed.error.issues[0]?.message;
    if (cf !== pw) next.confirm = "As senhas não são iguais.";
    return next;
  };

  const close = () => {
    setPassword("");
    setConfirm("");
    setErrors({});
    setSubmitted(false);
    onClose();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const next = validate(password, confirm);
    setErrors(next);
    if (next.password) {
      document.getElementById(`${FORM_ID}-nova`)?.focus();
      return;
    }
    if (next.confirm) {
      document.getElementById(`${FORM_ID}-confirma`)?.focus();
      return;
    }
    setPatientPassword(patientId);
    close();
    onSaved();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      size="sm"
      placement="bottom"
      title={hasPassword ? "Alterar senha" : "Criar senha"}
      description="A senha é opcional. Você continua podendo entrar pelo link enviado ao seu e-mail."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} variant="primary">
            Salvar senha
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label="Nova senha" htmlFor={`${FORM_ID}-nova`} hint="Use pelo menos 8 caracteres." error={errors.password}>
          <Input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (submitted) setErrors(validate(e.target.value, confirm));
            }}
          />
        </Field>
        <Field label="Repita a senha" htmlFor={`${FORM_ID}-confirma`} error={errors.confirm}>
          <Input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              if (submitted) setErrors(validate(password, e.target.value));
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}
