"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useSignOut } from "@/lib/api/viewer";

/** Conta sem senha (Google) com entrada antiga: sai e volta para as Configurações depois de entrar. */
export function SignInAgainDialog({ description, next = "/configuracoes", onClose }: { description: string; next?: string; onClose: () => void }) {
  const signOut = useSignOut();
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Entre de novo"
      description={description}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => void signOut(`/entrar?next=${encodeURIComponent(next)}`)}>
            Entrar de novo
          </Button>
        </>
      }
    />
  );
}
