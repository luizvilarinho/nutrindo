"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { errorCode } from "@/lib/api/errors";
import { confirmPassword, PASSWORD_HELP } from "@/lib/auth/confirm-password";
import { downloadZip, type DownloadFile } from "@/lib/download-zip";
import { passwordSchema } from "@nutrindo/core";

type Props = {
  email: string;
  hasPassword: boolean;
  title: string;
  description: string;
  /** Texto do botão, parado e enquanto gera. */
  action: string;
  busyAction: string;
  /** Pede os arquivos à API, que exige entrada recente. */
  generate: () => Promise<{ filename: string; files: DownloadFile[] }>;
  /** Opções do arquivo, antes da senha. */
  children?: ReactNode;
  onClose: () => void;
  onNeedsSignIn: () => void;
};

/**
 * Com senha: confirma a senha (entra de novo) e baixa. Sem senha (conta Google): a API aceita se a
 * entrada for recente; se não for, pede para sair e entrar de novo.
 */
export function ExportDialog({ email, hasPassword, title, description, action, busyAction, generate, children, onClose, onNeedsSignIn }: Props) {
  const toast = useToast();
  const formId = useId();
  const passwordId = useId();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Fechar enquanto gera desiste do arquivo. */
  const cancelled = useRef(false);

  function close() {
    cancelled.current = true;
    onClose();
  }

  async function confirm() {
    if (hasPassword && !passwordSchema.safeParse(password).success) {
      setError("Senha incorreta. Ela tem pelo menos 8 caracteres.");
      document.getElementById(passwordId)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (hasPassword && !(await confirmPassword(email, password))) {
        setError("Senha incorreta.");
        document.getElementById(passwordId)?.focus();
        return;
      }
      if (cancelled.current) return;
      const { filename, files } = await generate();
      if (cancelled.current) return;
      downloadZip(filename, files);
      onClose();
      toast(`Arquivo gerado: ${filename}.`);
    } catch (e) {
      if (cancelled.current) return;
      if (errorCode(e) === "PRECONDITION_FAILED") onNeedsSignIn();
      else setError("Não foi possível gerar o arquivo. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={close}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button onClick={close}>Cancelar</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy}>
            {busy ? busyAction : action}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void confirm();
        }}
      >
        {children && (
          <fieldset disabled={busy} className="min-w-0">
            {children}
          </fieldset>
        )}
        {hasPassword ? (
          <Field label="Senha do Nutrindo" htmlFor={passwordId} required error={error} help={PASSWORD_HELP}>
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
            />
          </Field>
        ) : (
          error && <Alert tone="danger">{error}</Alert>
        )}
      </form>
    </Dialog>
  );
}
