"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { useTRPC } from "@/trpc/client";
import { passwordSchema } from "@nutrindo/core";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** true = já tem senha (alterar). */
  hasPassword: boolean;
};

const FORM_ID = "senha-paciente";

/** Criar ou alterar a senha opcional do paciente. */
export function PasswordDialog({ open, onClose, onSaved, hasPassword }: Props) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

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
    setSaveError(null);
    onClose();
  };

  const submit = async (e: FormEvent) => {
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
    setSaving(true);
    setSaveError(null);
    // `password_set`: marca que a conta tem senha (quem entrou pelo Google também pode criar uma).
    const { error } = await createClient().auth.updateUser({ password, data: { password_set: true } });
    setSaving(false);
    if (error) {
      setSaveError(error.code === "same_password" ? "A nova senha precisa ser diferente da atual." : "Não foi possível salvar a senha. Tente de novo.");
      return;
    }
    void queryClient.invalidateQueries({ queryKey: trpc.patientArea.profile.queryKey() });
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
          <Button type="submit" form={FORM_ID} variant="primary" disabled={saving}>
            {saving ? "Salvando…" : "Salvar senha"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        {saveError && <Alert tone="danger">{saveError}</Alert>}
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
