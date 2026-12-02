/** Origem do app no navegador ("" no servidor), para montar links absolutos. */
export function appOrigin(): string {
  return typeof window === "undefined" ? "" : window.location.origin;
}

/** Link de aceite do convite. */
export function inviteUrl(token: string): string {
  return `${appOrigin()}/convite/${token}`;
}
