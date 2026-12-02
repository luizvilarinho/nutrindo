// Importação de pacientes por CSV: modelo, relatório de erros e download.
// A leitura e a validação das linhas ficam em @nutrindo/core (readPatientsCsv).
import { CSV_COLUMNS, toCsv, type ImportRow } from "@nutrindo/core";

/** Modelo com uma linha de exemplo. O e-mail é de domínio reservado (`.test`): se a linha ficar no arquivo, nenhum convite sai para um endereço real. */
export const TEMPLATE_CSV = [CSV_COLUMNS.join(";"), "Maria da Silva;maria.silva@exemplo.test;(11) 91234-5678;15/03/1990;F;Emagrecimento;não"].join("\r\n");

/** Relatório com as linhas que ficaram de fora e o motivo. */
export function errorReportCsv(rows: ImportRow[]): string {
  return toCsv(
    rows.filter((r) => r.errors.length > 0),
    [
      { header: "linha", value: (r) => String(r.line) },
      { header: "nome", value: (r) => r.name },
      { header: "email", value: (r) => r.email },
      { header: "erro", value: (r) => r.errors.join(", ") },
    ],
  );
}

/** Baixa um texto como arquivo CSV (com BOM, para o Excel ler os acentos). */
export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob(["﻿", content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
