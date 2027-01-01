// Textos da chave Pix usados em Configurações e na cobrança.
import { fmtPhone } from "@/lib/format";
import type { PixKeyType, PixSettings } from "@nutrindo/core";

export const PIX_KEY_TYPES: { value: PixKeyType; label: string }[] = [
  { value: "aleatoria", label: "Chave aleatória" },
  { value: "cpf", label: "CPF" },
  { value: "cnpj", label: "CNPJ" },
  { value: "telefone", label: "Celular" },
  { value: "email", label: "E-mail" },
];

export function pixKeyTypeLabel(keyType: PixKeyType): string {
  return PIX_KEY_TYPES.find((t) => t.value === keyType)?.label ?? "";
}

/** Chave como a pessoa costuma ver: CPF, CNPJ e celular com pontuação. */
export function displayPixKey({ keyType, key }: Pick<PixSettings, "keyType" | "key">): string {
  if (keyType === "cpf") return key.replace(/^(.{3})(.{3})(.{3})(.{2})$/, "$1.$2.$3-$4");
  if (keyType === "cnpj") return key.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
  if (keyType === "telefone") return fmtPhone(key.replace(/^\+55/, ""));
  return key;
}
