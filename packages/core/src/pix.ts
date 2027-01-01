// Chave Pix e código "copia e cola" do QR Code estático (manual do BR Code, Banco Central).
import { z } from "zod";

export type PixKeyType = "aleatoria" | "cpf" | "cnpj" | "telefone" | "email";

/** Dados para receber do nutricionista, com a chave já normalizada. */
export type PixSettings = { keyType: PixKeyType; key: string; holderName: string; city: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CNPJ_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Dígito verificador de módulo 11 do CPF e do CNPJ. */
function checkDigit(values: number[], weights: number[]): number {
  const rest = values.reduce((sum, v, i) => sum + v * weights[i]!, 0) % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** Valor de cada caractere: código ASCII menos 48 (o CNPJ pode ter letras). */
const valuesOf = (text: string) => [...text].map((c) => c.charCodeAt(0) - 48);

const allEqual = (text: string) => new Set(text).size === 1;

function isCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || allEqual(cpf)) return false;
  const v = valuesOf(cpf);
  return [9, 10].every((n) => checkDigit(v.slice(0, n), Array.from({ length: n }, (_, i) => n + 1 - i)) === v[n]);
}

function isCnpj(cnpj: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj) || allEqual(cnpj)) return false;
  const v = valuesOf(cnpj);
  return [12, 13].every((n) => checkDigit(v.slice(0, n), CNPJ_WEIGHTS.slice(13 - n)) === v[n]);
}

/** Chave no formato gravado pelo Banco Central, ou null se não for válida para o tipo. */
export function normalizePixKey(type: PixKeyType, value: string): string | null {
  const text = value.trim();
  switch (type) {
    case "cpf": {
      const digits = text.replace(/\D/g, "");
      return isCpf(digits) ? digits : null;
    }
    case "cnpj": {
      const cnpj = text.replace(/[./\-\s]/g, "").toUpperCase();
      return isCnpj(cnpj) ? cnpj : null;
    }
    case "telefone": {
      const digits = text.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
      return /^\d{10,11}$/.test(digits) ? `+55${digits}` : null;
    }
    case "email": {
      const email = text.toLowerCase();
      return email.length <= 77 && z.email().safeParse(email).success ? email : null;
    }
    case "aleatoria": {
      const key = text.toLowerCase();
      return UUID.test(key) ? key : null;
    }
  }
}

const KEY_ERROR: Record<PixKeyType, string> = {
  cpf: "CPF inválido. Confira os 11 números.",
  cnpj: "CNPJ inválido. Confira os 14 caracteres.",
  telefone: "Informe DDD e número, como (11) 98765-4321",
  email: "Informe um e-mail válido, de até 77 caracteres",
  aleatoria: "Chave aleatória inválida. Copie do app do seu banco, com os hífens.",
};

/** Só os caracteres simples do código Pix: tira acentos e símbolos, junta espaços e corta em `max`. */
export function pixText(text: string, max: number): string {
  return text
    .normalize("NFD")
    .replace(/\s+/g, " ")
    .replace(/[^A-Za-z0-9 .,/()-]/g, "")
    .replace(/ +/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** Nome ou cidade: precisa sobrar texto depois da limpeza, porque o código Pix não aceita campo vazio. */
const pixTextSchema = (max: number, message: string) =>
  z
    .string()
    .trim()
    .min(2, message)
    .max(max, `Use até ${max} caracteres`)
    .refine((v) => pixText(v, max) !== "", message);

export const pixSettingsSchema = z
  .object({
    keyType: z.enum(["aleatoria", "cpf", "cnpj", "telefone", "email"]),
    key: z.string().max(200),
    holderName: pixTextSchema(100, "Informe o nome de quem recebe"),
    city: pixTextSchema(60, "Informe a cidade"),
  })
  .superRefine(
    (v, ctx) => {
      if (KEY_ERROR[v.keyType] && normalizePixKey(v.keyType, v.key) === null) ctx.addIssue({ code: "custom", path: ["key"], message: KEY_ERROR[v.keyType] });
    },
    // Roda mesmo com o nome ou a cidade inválidos, para mostrar todos os erros de uma vez.
    { when: ({ value }) => typeof (value as { key?: unknown } | null)?.key === "string" },
  )
  .transform((v): PixSettings => ({ ...v, key: normalizePixKey(v.keyType, v.key)! }));

/** CRC16 do BR Code (polinômio 0x1021, início 0xFFFF), em 4 caracteres maiúsculos. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Campo do BR Code: identificador, tamanho com 2 dígitos e valor. */
const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** Chave e descrição dividem este espaço no campo 26. */
const KEY_AND_DESCRIPTION_MAX = 73;

/** Código Pix estático com valor. A descrição é cortada ou omitida para caber; a chave, nunca. */
export function pixPayload(input: { key: string; description: string; holderName: string; city: string; amountCents: number; txid: string }): string {
  const description = pixText(input.description, Math.max(0, KEY_AND_DESCRIPTION_MAX - input.key.length));
  const amount = `${Math.floor(input.amountCents / 100)}.${String(input.amountCents % 100).padStart(2, "0")}`;
  const body = [
    field("00", "01"),
    field("26", field("00", "br.gov.bcb.pix") + field("01", input.key) + (description ? field("02", description) : "")),
    field("52", "0000"),
    field("53", "986"),
    field("54", amount),
    field("58", "BR"),
    field("59", pixText(input.holderName, 25)),
    field("60", pixText(input.city, 15)),
    field("62", field("05", input.txid)),
    "6304",
  ].join("");
  return body + crc16(body);
}
