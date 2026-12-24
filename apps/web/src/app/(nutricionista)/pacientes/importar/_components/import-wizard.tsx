"use client";

import { CircleCheck, Download, RefreshCw, Send, TriangleAlert, Upload } from "lucide-react";
import Link from "next/link";
import { useState, type ChangeEvent } from "react";
import { PageContainer } from "@/components/page-container";
import { PlanLimitNotice } from "@/components/domain/plan-limit-notice";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { RadioGroup } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/api/errors";
import { useImportPatients, usePatientList } from "@/lib/api/patients";
import { cn } from "@/lib/cn";
import { usePlanLimit } from "@/lib/billing/limit";
import { fmtNumber, plural } from "@/lib/format";
import { APP_TIME_ZONE, CSV_COLUMNS, IMPORT_MAX_ROWS, readPatientsCsv, todayIn, type ImportRow } from "@nutrindo/core";
import { TEMPLATE_CSV, downloadCsv, errorReportCsv } from "../_lib/csv";

type Step = "arquivo" | "conferir" | "pronto";

const STEPS: { key: Step; label: string }[] = [
  { key: "arquivo", label: "Arquivo" },
  { key: "conferir", label: "Conferir" },
  { key: "pronto", label: "Pronto" },
];

const COLUMN_HELP: Record<(typeof CSV_COLUMNS)[number], string> = {
  nome: "obrigatória",
  email: "opcional, usado no convite",
  telefone: "opcional, com DDD",
  data_nascimento: "opcional, DD/MM/AAAA",
  sexo: "opcional, F ou M",
  objetivo: "opcional, até 120 caracteres",
  atendimento_remoto: "opcional, sim ou não",
};

/** Resposta a "Estes pacientes são atendidos a distância?" (vale para as linhas sem a coluna preenchida). */
type RemoteAnswer = "sim" | "nao" | "alguns";

function Stepper({ step }: { step: Step }) {
  const current = STEPS.findIndex((s) => s.key === step);
  return (
    <ol aria-label="Passos da importação" className="flex flex-wrap items-center gap-2 type-body-sm">
      {STEPS.map((s, i) => (
        <li key={s.key} aria-current={i === current ? "step" : undefined} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden="true" className="h-px w-6 bg-border-strong" />}
          <span
            className={cn(
              "grid size-6 place-items-center rounded-sm type-caption tabular-nums",
              i < current && "bg-primary text-neutral-0",
              i === current && "bg-primary-subtle text-green-800 ring-1 ring-primary",
              i > current && "bg-neutral-100 text-text-tertiary",
            )}
          >
            {i + 1}
          </span>
          <span className={cn(i === current ? "font-medium text-text" : "text-text-secondary")}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** E-mails já cadastrados (ativos e inativos), para marcar as linhas repetidas na conferência. */
function useTakenEmails() {
  const list = usePatientList({ situation: "todos" });
  const emails = list.data
    ? new Set(list.data.rows.map((p) => p.email?.toLowerCase()).filter((e): e is string => Boolean(e)))
    : null;
  return { emails, isError: list.isError, retry: () => list.refetch() };
}

function FileStep({ onRead }: { onRead: (fileName: string, rows: ImportRow[], ignoredColumns: string[]) => void }) {
  const [error, setError] = useState<string | null>(null);
  const taken = useTakenEmails();

  if (taken.isError) {
    return (
      <Card>
        <ErrorState onRetry={taken.retry} />
      </Card>
    );
  }
  if (!taken.emails) return <Skeleton className="h-64 w-full rounded-md" />;
  const emails = taken.emails;

  function read(fileName: string, text: string) {
    const result = readPatientsCsv(text, emails, todayIn(APP_TIME_ZONE, new Date()));
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    onRead(fileName, result.rows, result.ignoredColumns);
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      setError("Escolha um arquivo .csv. Planilhas do Excel ou do Google precisam ser salvas como CSV antes.");
      return;
    }
    // O Excel em português salva "CSV (separado por vírgulas)" em ANSI: se não for UTF-8 válido, lê como Windows-1252.
    const bytes = await file.arrayBuffer();
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
    read(file.name, text);
  }

  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Card>
        <CardHeader title="Modelo" description="Uma linha por paciente, com estas colunas" />
        <ul className="flex flex-col gap-2 type-body-sm">
          {CSV_COLUMNS.map((c) => (
            <li key={c} className="flex flex-wrap gap-x-2">
              <code className="font-medium text-text">{c}</code>
              <span className="text-text-tertiary">{COLUMN_HELP[c]}</span>
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={() => downloadCsv("modelo-pacientes-nutrindo.csv", TEMPLATE_CSV)}>
          <Download aria-hidden="true" className="size-4" />
          Baixar modelo CSV
        </Button>
      </Card>

      <Card>
        <CardHeader title="Arquivo" description="Separado por ponto e vírgula ou vírgula, com os nomes das colunas na primeira linha" />
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-border-strong bg-surface-muted px-4 py-10 text-center transition-colors duration-150 ease-out focus-within:border-primary hover:border-primary hover:bg-primary-subtle">
          <Upload aria-hidden="true" className="size-6 text-primary" strokeWidth={1.5} />
          <span className="font-medium text-text">Escolher arquivo CSV</span>
          <span className="type-body-sm text-text-tertiary">Os pacientes só entram depois que você conferir</span>
          <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
        </label>
        {error && <Alert tone="danger">{error}</Alert>}
      </Card>
    </div>
  );
}

function ReviewStep({
  fileName,
  rows,
  ignoredColumns,
  onImport,
  onReset,
  pending,
  error,
}: {
  fileName: string;
  rows: ImportRow[];
  ignoredColumns: string[];
  onImport: (remote: RemoteAnswer) => void;
  onReset: () => void;
  pending: boolean;
  error: unknown;
}) {
  const [filter, setFilter] = useState<"todas" | "erro">("todas");
  const [remote, setRemote] = useState<RemoteAnswer>("nao");
  const valid = rows.filter((r) => r.data).length;
  const invalid = rows.length - valid;
  const shown = filter === "erro" ? rows.filter((r) => !r.data) : rows;
  const withoutRemoteColumn = rows.filter((r) => r.data && r.remote === null).length;
  const overLimit = valid > usePlanLimit().remaining;
  const tooManyRows = valid > IMPORT_MAX_ROWS;

  return (
    <Card padding="flush" aria-labelledby="conferir-titulo">
      <div className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex min-w-0 flex-col">
          <h2 id="conferir-titulo" className="type-h4">
            Conferir linhas
          </h2>
          <p className="truncate type-body-sm text-text-tertiary tabular-nums" title={fileName}>
            {fileName} · {plural(valid, "linha válida", "linhas válidas")} · {plural(invalid, "com erro", "com erro")}
          </p>
        </div>
        {invalid > 0 && (
          <Segmented
            label="Linhas exibidas"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "todas", label: "Todas", count: rows.length },
              { value: "erro", label: "Só com erro", count: invalid },
            ]}
          />
        )}
      </div>

      <div className="max-h-[480px] overflow-auto border-y border-border">
        <table className="w-full min-w-[720px] border-collapse type-body-sm">
          <thead className="sticky top-0 z-10 bg-surface-muted text-left text-text-secondary">
            <tr>
              <th scope="col" className="h-10 px-4 font-medium sm:pl-6">
                Linha
              </th>
              <th scope="col" className="h-10 px-4 font-medium">
                Nome
              </th>
              <th scope="col" className="h-10 px-4 font-medium">
                E-mail
              </th>
              <th scope="col" className="h-10 px-4 font-medium">
                Nascimento
              </th>
              <th scope="col" className="h-10 px-4 font-medium">
                Sexo
              </th>
              <th scope="col" className="h-10 px-4 font-medium sm:pr-6">
                Situação
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.line} className="border-t border-border align-top">
                <td className="px-4 py-2 tabular-nums text-text-tertiary sm:pl-6">{r.line}</td>
                <td className="max-w-[200px] truncate px-4 py-2 font-medium" title={r.name}>
                  {r.name || "—"}
                </td>
                <td className="max-w-[220px] truncate px-4 py-2 text-text-secondary" title={r.email}>
                  {r.email || "—"}
                </td>
                <td className="px-4 py-2 tabular-nums text-text-secondary">{r.birthDate || "—"}</td>
                <td className="px-4 py-2 text-text-secondary">{r.sex || "—"}</td>
                <td className="px-4 py-2 sm:pr-6">
                  {r.data ? (
                    <Badge tone="success" icon={CircleCheck}>
                      Pronta
                    </Badge>
                  ) : (
                    <span className="flex items-start gap-2 text-warning-text">
                      <TriangleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" />
                      {r.errors.join(", ")}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-4 px-4 py-4 sm:px-6">
        {ignoredColumns.length > 0 && (
          <Alert tone="warning" title="Algumas colunas não foram lidas">
            {ignoredColumns.join(", ")}: esses dados ficam de fora. Para trazê-los, renomeie as colunas como no modelo e envie o arquivo de novo.
          </Alert>
        )}
        {valid === 0 ? (
          <Alert tone="warning" title="Nenhuma linha pode ser importada">
            Corrija o arquivo com a ajuda do relatório de erros e envie de novo.
          </Alert>
        ) : (
          <>
            {withoutRemoteColumn > 0 && (
              <RadioGroup
                legend="Estes pacientes são atendidos a distância?"
                name="importar-remoto"
                value={remote}
                onChange={setRemote}
                options={[
                  { value: "sim", label: "Sim", description: "Por vídeo, telefone ou mensagem, fora do Nutrindo. No primeiro acesso, cada um aceita o termo que o conselho exige." },
                  { value: "nao", label: "Não", description: "Entram como atendimento presencial." },
                  { value: "alguns", label: "Alguns, marcar depois", description: "Entram como presenciais. Marque “Atendo este paciente a distância” no cadastro de cada um." },
                ]}
              />
            )}
            {withoutRemoteColumn < valid && (
              <p className="type-body-sm text-text-secondary">
                {withoutRemoteColumn === 0
                  ? "O atendimento a distância vem da coluna atendimento_remoto do arquivo."
                  : "Nas linhas com a coluna atendimento_remoto preenchida, vale o que está no arquivo."}
              </p>
            )}
            <p className="type-body-sm text-text-secondary">
              {invalid > 0 ? "As linhas com erro ficam de fora. " : ""}
              Nenhum convite é enviado agora: depois de importar, você gera os links na lista de pacientes e envia um a um pelo WhatsApp.
            </p>
          </>
        )}
        {valid > 0 && <PlanLimitNotice adding={valid} />}
        {/* Se nem cabe na faixa, dividir o arquivo não resolve: fica só o aviso da faixa. */}
        {tooManyRows && !overLimit && (
          <Alert tone="warning" title={`Cada arquivo pode ter até ${fmtNumber(IMPORT_MAX_ROWS)} pacientes`}>
            Este tem {fmtNumber(valid)}. Divida a planilha em arquivos menores, com os nomes das colunas na primeira linha de cada um, e
            importe um por vez.
          </Alert>
        )}
        {error != null && <Alert tone="danger">{errorMessage(error, "Não foi possível importar. Tente de novo.")}</Alert>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onReset} disabled={pending}>
            <RefreshCw aria-hidden="true" className="size-4" />
            Trocar arquivo
          </Button>
          {invalid > 0 && (
            <Button variant="secondary" onClick={() => downloadCsv("relatorio-erros-importacao.csv", errorReportCsv(rows))}>
              <Download aria-hidden="true" className="size-4" />
              Baixar relatório de erros
            </Button>
          )}
          <Button variant="primary" disabled={valid === 0 || overLimit || tooManyRows || pending} onClick={() => onImport(remote)}>
            {pending ? "Importando…" : `Importar ${plural(valid, "paciente", "pacientes")}`}
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** Importação de pacientes por CSV em 3 passos: arquivo → conferir → pronto. */
export function ImportWizard() {
  const [step, setStep] = useState<Step>("arquivo");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [ignoredColumns, setIgnoredColumns] = useState<string[]>([]);
  const [imported, setImported] = useState(0);
  const importBatch = useImportPatients();

  function reset() {
    importBatch.reset();
    setRows([]);
    setFileName("");
    setStep("arquivo");
  }

  function handleImport(remote: RemoteAnswer) {
    if (importBatch.isPending) return;
    const data = rows.flatMap((r) => (r.data ? [{ ...r.data, remoteCare: r.remote ?? remote === "sim" }] : []));
    importBatch.mutate(
      { fileName, rows: data, rejectedRows: rows.length - data.length },
      {
        onSuccess: (r) => {
          setImported(r.created.length);
          setStep("pronto");
        },
      },
    );
  }

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: "Pacientes", href: "/pacientes" }, { label: "Importar planilha" }]}
        title="Importar pacientes"
        subtitle="Traga sua lista de uma planilha salva em CSV. Você confere tudo antes de importar."
      />
      <Stepper step={step} />

      {step === "arquivo" && (
        <FileStep
          onRead={(name, parsed, ignored) => {
            setFileName(name);
            setRows(parsed);
            setIgnoredColumns(ignored);
            setStep("conferir");
          }}
        />
      )}

      {step === "conferir" && (
        <ReviewStep
          fileName={fileName}
          rows={rows}
          ignoredColumns={ignoredColumns}
          onImport={handleImport}
          onReset={reset}
          pending={importBatch.isPending}
          error={importBatch.error}
        />
      )}

      {step === "pronto" && (
        <Card className="items-center py-12 text-center sm:py-12">
          <CircleCheck aria-hidden="true" className="size-12 text-success" strokeWidth={1.5} />
          <div className="flex max-w-[440px] flex-col gap-2">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-text">
              {plural(imported, "paciente importado", "pacientes importados")}
            </h2>
            <p className="type-body text-text-secondary">
              Nenhum convite foi enviado ainda. Na lista, selecione os pacientes sem convite e use Convidar selecionados: o app gera os links e você envia um a um.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/pacientes?acesso=sem-convite" className={buttonClasses("primary")}>
              <Send aria-hidden="true" className="size-4" />
              Ir para os convites
            </Link>
            <Link href="/pacientes" className={buttonClasses("secondary")}>
              Ver pacientes
            </Link>
            <Button variant="secondary" onClick={reset}>
              Importar outro arquivo
            </Button>
          </div>
        </Card>
      )}
    </PageContainer>
  );
}
