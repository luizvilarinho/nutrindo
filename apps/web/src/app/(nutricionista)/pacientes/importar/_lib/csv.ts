// Importação de pacientes por CSV: modelo, arquivo de exemplo, relatório de erros e download.
// A leitura e a validação das linhas ficam em @nutrindo/core (readPatientsCsv).
import { CSV_COLUMNS, toCsv, type ImportRow } from "@nutrindo/core";

export const TEMPLATE_CSV = [CSV_COLUMNS.join(";"), "Maria da Silva;maria.silva@exemplo.com;(11) 91234-5678;15/03/1990;F;Emagrecimento;não"].join("\r\n");

/** Arquivo de exemplo: 12 linhas válidas e 3 com erro. */
export const EXAMPLE_CSV = [
  CSV_COLUMNS.join(";"),
  "Cecília Barros;cecilia.barros@exemplo.com.br;(11) 99876-1234;12/04/1988;F;Emagrecimento",
  "Otávio Prates;otavio.prates@exemplo.com.br;(21) 98765-4321;03/09/1979;M;Hipertensão",
  'Yasmin Queiroz;yasmin.queiroz@exemplo.com.br;;22/01/1995;F;"Reeducação alimentar; melhora do sono"',
  "Murilo Fontes;murilo.fontes@exemplo.com.br;(31) 99123-4567;17/06/1990;M;Hipertrofia",
  "Elisa Brandão;elisa.brandao@exemplo.com.br;(41) 3322-1100;08/11/1983;F;Controle glicêmico",
  "Caio Sampaio;;(11) 97777-2020;30/12/2001;M;Performance esportiva",
  "Lorena Vidal;lorena.vidal@exemplo.com.br;(85) 98888-3030;14/02/1992;F;Gestação",
  "Samuel Peixoto;samuel.peixoto@exemplo.com.br;(61) 99555-4040;25/07/1975;M;Colesterol alto",
  "Jéssica Amaral;jessica.amaral@exemplo.com.br;;05/05/1998;F;Saúde intestinal",
  "Heitor Nogueira;heitor.nogueira@exemplo.com.br;(51) 98111-5050;19/10/1986;M;Emagrecimento",
  "Valéria Pinheiro;valeria.pinheiro@exemplo.com.br;(71) 99222-6060;;F;Reeducação alimentar",
  "Wagner Toledo;wagner.toledo@exemplo.com.br;(19) 98333-7070;11/03/1969;M;Hipertensão",
  ";sem.nome@exemplo.com.br;(11) 98444-8080;01/01/1990;F;Emagrecimento",
  "Rita Campos;rita.campos@exemplo;(11) 98555-9090;09/08/1991;F;Hipertrofia",
  "Márcio Lessa;marcio.lessa@exemplo.com.br;(11) 98666-1010;10/05/2031;M;Ganho de massa",
].join("\r\n");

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
