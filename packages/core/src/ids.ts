// `crypto` global (navegador e Node 22). O core não carrega os tipos do DOM nem do Node.
const { crypto } = globalThis as unknown as { crypto: { getRandomValues<T extends Uint8Array>(array: T): T } };

/**
 * Id curto e aleatório para partes do documento do plano (refeição, item, opção): "pl-1a2b3c4d".
 * Usa `getRandomValues`, que existe em qualquer contexto (inclusive http pela rede local).
 */
export function newLocalId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Uuid v4 gerado na tela para o lançamento (envio repetido usa o mesmo id). `crypto.randomUUID` não existe
 * em http pela rede local.
 */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
