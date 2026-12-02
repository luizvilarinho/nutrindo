"use client";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/ui/use-copy";
import { useInAppBrowser } from "@/lib/auth/use-in-app-browser";

const APP_NAMES = { instagram: "do Instagram", facebook: "do Facebook", whatsapp: "do WhatsApp" } as const;

/** Aviso no navegador embutido de rede social: entrar e o link do e-mail funcionam melhor no navegador. */
export function InAppNotice() {
  const app = useInAppBrowser();
  const [copied, copy] = useCopy();
  if (!app) return null;
  return (
    <Alert
      tone="warning"
      title="Abra no navegador para entrar"
      action={
        <Button size="sm" onClick={() => copy(window.location.href)}>
          {copied ? "Link copiado" : "Copiar link"}
        </Button>
      }
    >
      Você está no navegador {APP_NAMES[app]}. Use o menu da tela para abrir no navegador do celular ou copie o link e cole lá.
    </Alert>
  );
}
