"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { ExportDialog } from "@/components/domain/export-dialog";
import { SignInAgainDialog } from "@/components/domain/sign-in-again-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useExportMonth } from "@/lib/api/exports";
import { useSettings } from "@/lib/api/settings";
import { fmtMonthYear } from "@/lib/format";

/** Baixa a planilha do mês aberto na tela, com ou sem o nome dos pacientes. */
export function MonthDownload({ month }: { month: string }) {
  const toast = useToast();
  const settings = useSettings();
  const exportMonth = useExportMonth();
  const [dialog, setDialog] = useState<"baixar" | "entrar" | null>(null);
  const [withNames, setWithNames] = useState(true);
  /** Fecha só o próprio diálogo: ao ser trocado por "Entre de novo", o anterior avisa que fechou depois da troca. */
  const close = (which: typeof dialog) => () => setDialog((current) => (current === which ? null : current));

  async function open() {
    // O diálogo precisa saber se a conta tem senha.
    const account = settings.data ?? (await settings.refetch()).data;
    if (!account) return toast("Não foi possível abrir o download. Tente de novo.", "info");
    setWithNames(true);
    setDialog("baixar");
  }

  return (
    <>
      <Button onClick={() => void open()}>
        <Download aria-hidden="true" className="size-4" />
        Baixar planilha
      </Button>
      {dialog === "baixar" && settings.data && (
        <ExportDialog
          email={settings.data.nutritionist.email}
          hasPassword={settings.data.hasPassword}
          title="Baixar planilha"
          description={`Arquivo do Excel (.xlsx) com o resumo e os recebimentos de ${fmtMonthYear(`${month}-01`)}.`}
          action="Baixar"
          busyAction="Gerando…"
          generate={() => exportMonth.mutateAsync({ month, withNames })}
          onClose={close("baixar")}
          onNeedsSignIn={() => setDialog("entrar")}
        >
          <Checkbox
            data-autofocus // vem antes da senha: o foco não pula a opção
            label="Incluir o nome dos pacientes"
            description="Desmarque se for enviar a planilha para outra pessoa."
            checked={withNames}
            onChange={(e) => setWithNames(e.target.checked)}
          />
        </ExportDialog>
      )}
      {dialog === "entrar" && (
        <SignInAgainDialog
          description="Para baixar a planilha, entre de novo. Depois, volte aqui e clique em Baixar planilha."
          next={`/mes?mes=${month}`}
          onClose={close("entrar")}
        />
      )}
    </>
  );
}
