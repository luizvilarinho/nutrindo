// Linha de log de uma falha do Mercado Pago, para diagnóstico no servidor. O texto devolvido por ele pode
// trazer e-mail, documento, número do cartão ou token: tudo isso sai mascarado antes de ir para o log.

const EMAIL = /[^\s"'<>()[\]{},;:@]+@[^\s"'<>()[\]{},;:@]+/g;
/** Cadeia longa com dígito (token do cartão, access token, ids opacos). */
const TOKEN = /(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}/g;
/** 6 ou mais dígitos, com ou sem separador (cartão, CPF, CNPJ, telefone). */
const DIGITS = /\d(?:[ .-]?\d){5,}/g;
const MAX_LENGTH = 300;

/** Texto do Mercado Pago sem e-mails, tokens e sequências de 6 ou mais dígitos, limitado a 300 caracteres. */
export function maskProviderText(text: string): string {
  const masked = text.replace(EMAIL, "[e-mail]").replace(TOKEN, "[token]").replace(DIGITS, "[número]");
  return masked.length > MAX_LENGTH ? `${masked.slice(0, MAX_LENGTH)}…` : masked;
}

/** O que o SDK expõe de uma resposta de erro: status HTTP, mensagem e `cause[]` (`{ code, description }`). */
export type ProviderErrorInfo = { name: string; status: number; message: string; causes: unknown[] };

function causeText(cause: unknown): string | null {
  if (!cause || typeof cause !== "object") return null;
  const { code, description } = cause as { code?: unknown; description?: unknown };
  const codeText = typeof code === "string" || typeof code === "number" ? maskProviderText(String(code)) : "?";
  return typeof description === "string" && description.trim() ? `${codeText} ${maskProviderText(description)}` : codeText;
}

/** Uma linha com a operação, o status HTTP, os códigos de erro e a mensagem mascarada. Nunca o corpo da requisição. */
export function providerErrorLine(operation: string, error: ProviderErrorInfo): string {
  const causes = error.causes.map(causeText).filter((c): c is string => c !== null);
  return [
    `Mercado Pago: ${operation} falhou`,
    `HTTP ${error.status > 0 ? error.status : "sem resposta"}`,
    error.name,
    `causas: ${causes.length ? causes.join(" | ") : "nenhuma"}`,
    `mensagem: ${maskProviderText(error.message)}`,
  ].join("; ");
}
