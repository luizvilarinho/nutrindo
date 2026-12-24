// CSV: leitura simples (";" ou ",", aspas duplas), validação da importação de pacientes por linha
// e geração de arquivo (exportação e relatórios).
import type { PatientData } from "./domain";
import { optionalEmailSchema, phoneSchema } from "./schemas";
import { normalize } from "./text";

export const CSV_COLUMNS = ["nome", "email", "telefone", "data_nascimento", "sexo", "objetivo", "atendimento_remoto"] as const;

/** Máximo de pacientes por importação (a API recusa acima disso e a tela avisa antes de enviar). */
export const IMPORT_MAX_ROWS = 500;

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

/** `ignoredColumns`: colunas do cabeçalho que não são do modelo (como escritas no arquivo). */
export type ParseResult = { ok: true; rows: ImportRow[]; ignoredColumns: string[] } | { ok: false; error: string };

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
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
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
 * Lê o arquivo e valida cada linha. `takenEmails` são os e-mails já cadastrados (minúsculos);
 * `today` ("AAAA-MM-DD", no fuso do app) barra nascimento no futuro.
 * Erros de arquivo (vazio, sem a coluna nome, sem linhas) voltam em `error`.
 */
export function readPatientsCsv(text: string, takenEmails: Set<string>, today: string): ParseResult {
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
    else if (birthDate && birthDate > today) errors.push("Data de nascimento no futuro");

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
  const known: readonly string[] = CSV_COLUMNS;
  const ignoredColumns = [...index].filter(([key]) => key !== "" && !known.includes(key)).map(([, i]) => header[i]!.trim());
  return { ok: true, rows, ignoredColumns };
}

/** Campo de CSV. Começando com = + - @ (ou tab), ganha um ' para o Excel não ler como fórmula. */
function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export type CsvColumn<T> = { header: string; value: (row: T) => string | number | null | undefined };

/** Monta um CSV com ";" e quebra de linha CRLF (o formato que o Excel em português abre direto). */
export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const lines = [columns.map((c) => csvField(c.header)).join(";")];
  for (const row of rows) lines.push(columns.map((c) => csvField(String(c.value(row) ?? ""))).join(";"));
  return lines.join("\r\n");
}
