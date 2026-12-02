// Importação de pacientes por CSV: leitura simples (";" ou ",", aspas duplas), validação por linha,
// modelo, arquivo de exemplo e relatório de erros.
import { normalize } from "@/lib/food-search";
import { toISODate } from "@/lib/format";
import type { PatientData } from "@/lib/mock/actions";
import { optionalEmailSchema, phoneSchema } from "@/lib/validation";

export const CSV_COLUMNS = ["nome", "email", "telefone", "data_nascimento", "sexo", "objetivo", "atendimento_remoto"] as const;

export type ImportRow = {
  /** Número da linha no arquivo (o cabeçalho é a linha 1). */
  line: number;
  name: string;
  email: string;
  birthDate: string;
  sex: string;
  /** Coluna opcional `atendimento_remoto` (sim/não); null quando vazia ou ausente. */
  remote: boolean | null;
  /** Dados prontos para importar, ou null quando a linha tem erro. */
  data: PatientData | null;
  errors: string[];
};

export type ParseResult = { ok: true; rows: ImportRow[] } | { ok: false; error: string };

function detectDelimiter(firstLine: string): ";" | "," {
  let semi = 0;
  let comma = 0;
  let quoted = false;
  for (const ch of firstLine) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === ";") semi++;
    else if (!quoted && ch === ",") comma++;
  }
  return semi >= comma ? ";" : ",";
}

export type CsvTable = {
  rows: string[][];
  /** Linha física (no arquivo) em que cada linha lógica começa; difere quando há quebra de linha entre aspas. */
  lines: number[];
  /** Linha onde abriu uma aspa que nunca fecha, ou null. */
  unclosedQuoteLine: number | null;
};

/**
 * Divide o texto em linhas e campos, respeitando aspas duplas ("" vira ").
 * Aspa só abre um trecho entre aspas no início do campo; no meio do campo, vale como caractere.
 * O separador é detectado pela primeira linha não vazia.
 */
export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^﻿/, "");
  const delimiter = detectDelimiter(clean.split(/\r?\n/).find((l) => l.trim() !== "") ?? "");
  const rows: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let quoteLine = 0;
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        if (ch === "\n" || (ch === "\r" && clean[i + 1] !== "\n")) line++;
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      quoted = true;
      quoteLine = line;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      lines.push(rowLine);
      line++;
      rowLine = line;
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
    lines.push(rowLine);
  }
  return { rows, lines, unclosedQuoteLine: quoted ? quoteLine : null };
}

/** "15/03/1990" ou "1990-03-15" → "1990-03-15"; vazio → ""; inválida → null. */
function parseBirthDate(value: string): string | null {
  if (value === "") return "";
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const [y, m, d] = br ? [Number(br[3]), Number(br[2]), Number(br[1])] : iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : [0, 0, 0];
  if (!y) return null;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return toISODate(date);
}

function parseSex(value: string): PatientData["sex"] | undefined {
  const v = normalize(value);
  if (v === "") return null;
  if (v === "f" || v === "feminino") return "F";
  if (v === "m" || v === "masculino") return "M";
  return undefined;
}

/** "sim"/"não" (e variações) → true/false; vazio → null; outro valor → undefined. */
function parseYesNo(value: string): boolean | null | undefined {
  const v = normalize(value);
  if (v === "") return null;
  if (v === "sim" || v === "s") return true;
  if (v === "nao" || v === "n") return false;
  return undefined;
}

/**
 * Lê o arquivo e valida cada linha. `takenEmails` são os e-mails já cadastrados (minúsculos).
 * Erros de arquivo (vazio, sem a coluna nome, sem linhas) voltam em `error`.
 */
export function readPatientsCsv(text: string, takenEmails: Set<string>): ParseResult {
  const { rows: all, lines, unclosedQuoteLine } = parseCsv(text);
  if (unclosedQuoteLine !== null) {
    return {
      ok: false,
      error: `Há uma aspa (") sem par na linha ${unclosedQuoteLine}. Feche a aspa ou remova-a e envie o arquivo de novo.`,
    };
  }
  const nonEmpty = all.filter((r) => r.some((f) => f.trim() !== ""));
  if (nonEmpty.length === 0) return { ok: false, error: "O arquivo está vazio." };

  const header = all.find((r) => r.some((f) => f.trim() !== "")) ?? [];
  const index = new Map(header.map((h, i) => [normalize(h).replace(/\s+/g, "_").replace(/^e_mail$/, "email"), i]));
  if (!index.has("nome")) {
    return { ok: false, error: "A coluna nome não foi encontrada. Confira se a primeira linha tem os nomes das colunas, como no modelo." };
  }
  const headerLine = all.indexOf(header);
  const get = (r: string[], col: (typeof CSV_COLUMNS)[number]) => {
    const i = index.get(col);
    return i === undefined ? "" : (r[i] ?? "").trim();
  };

  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  all.forEach((r, i) => {
    if (i <= headerLine || r.every((f) => f.trim() === "")) return;
    const name = get(r, "nome");
    const email = get(r, "email");
    const phone = get(r, "telefone");
    const birthRaw = get(r, "data_nascimento");
    const sexRaw = get(r, "sexo");
    const objective = get(r, "objetivo");
    const remote = parseYesNo(get(r, "atendimento_remoto"));
    const errors: string[] = [];

    if (name.length === 0) errors.push("Nome vazio");
    else if (name.length < 2) errors.push("Nome com menos de 2 letras");

    const emailKey = email.toLowerCase();
    if (email && !optionalEmailSchema.safeParse(email).success) errors.push("E-mail inválido");
    else if (email && takenEmails.has(emailKey)) errors.push("E-mail já cadastrado em outro paciente");
    else if (email && seen.has(emailKey)) errors.push("E-mail repetido no arquivo");
    if (email) seen.add(emailKey);

    const phoneResult = phoneSchema.safeParse(phone);
    if (!phoneResult.success) errors.push("Telefone inválido (use DDD e número)");

    const birthDate = parseBirthDate(birthRaw);
    if (birthDate === null) errors.push("Data de nascimento inválida (use DD/MM/AAAA)");
    else if (birthDate && birthDate > toISODate()) errors.push("Data de nascimento no futuro");

    const sex = parseSex(sexRaw);
    if (sex === undefined) errors.push("Sexo inválido (use F ou M)");

    if (objective.length > 120) errors.push("Objetivo com mais de 120 caracteres");

    if (remote === undefined) errors.push("Atendimento remoto inválido (use sim ou não)");

    rows.push({
      line: lines[i] ?? i + 1,
      name,
      email,
      birthDate: birthRaw,
      sex: sexRaw,
      remote: remote ?? null,
      errors,
      data:
        errors.length === 0
          ? {
              name,
              email: email || null,
              phone: phoneResult.success ? phoneResult.data : null,
              birthDate: birthDate || null,
              sex: sex ?? null,
              objective,
              remoteCare: remote ?? false,
            }
          : null,
    });
  });

  if (rows.length === 0) return { ok: false, error: "O arquivo só tem o cabeçalho. Inclua uma linha por paciente." };
  return { ok: true, rows };
}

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

/** Campo do relatório. Começando com = + - @ (ou tab), ganha um ' para o Excel não ler como fórmula. */
function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Relatório com as linhas que ficaram de fora e o motivo. */
export function errorReportCsv(rows: ImportRow[]): string {
  const lines = [["linha", "nome", "email", "erro"].join(";")];
  for (const r of rows) {
    if (r.errors.length === 0) continue;
    lines.push([String(r.line), r.name, r.email, r.errors.join(", ")].map(csvField).join(";"));
  }
  return lines.join("\r\n");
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
