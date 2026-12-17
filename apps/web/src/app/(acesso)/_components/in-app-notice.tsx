"use client";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/ui/use-copy";
import { useInAppBrowser } from "@/lib/auth/use-in-app-browser";

const APP_NAMES = { instagram: "do Instagram", facebook: "do Facebook", whatsapp: "do WhatsApp" } as const;

/**
 * Aviso no navegador embutido de rede social. Dá para continuar nele (o código do e-mail funciona aqui);
 * abrir no navegador do celular fica como opção, para quem preferir.
 */
export function InAppNotice() {
  const app = useInAppBrowser();
  const [copied, copy, copyFailed] = useCopy();
  if (!app) return null;
  return (
    <Alert
      tone="info"
      title={`Você está no navegador ${APP_NAMES[app]}`}
      action={
        <Button size="sm" onClick={() => copy(window.location.href)}>
          {copied ? "Link copiado" : "Copiar link"}
        </Button>
      }
    >
      <p>
        Pode continuar por aqui. Se enviarmos um código por e-mail, é só digitá-lo nesta tela. Se preferir, use o menu da tela para
        abrir no navegador do celular ou copie o link e cole lá.
      </p>
      {copyFailed && (
        <p className="mt-2">
          Não foi possível copiar. Toque e segure o endereço para copiar:{" "}
          <span className="font-medium break-all select-all">{window.location.href}</span>
        </p>
      )}
    </Alert>
  );
}
