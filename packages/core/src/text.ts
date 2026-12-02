// Texto sem acento e sem caixa, para busca e comparação.

/** Minúsculas, sem acento e sem pontuação. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** "marina@exemplo.com" → "m•••@exemplo.com". */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user?.charAt(0) ?? ""}•••@${domain}`;
}

/** Todos os termos da busca aparecem no texto (sem acento/maiúscula). Busca vazia casa tudo. */
export function matchesText(text: string, query: string): boolean {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (terms.length === 0) return true;
  const t = normalize(text);
  return terms.every((term) => t.includes(term));
}
