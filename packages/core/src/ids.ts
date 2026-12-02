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
