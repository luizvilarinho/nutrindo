/** Origem do app no navegador ("" no servidor), para montar links absolutos. */
export function appOrigin(): string {
  return typeof window === "undefined" ? "" : window.location.origin;
}

/** Link de aceite do convite. */
export function inviteUrl(token: string): string {
  return `${appOrigin()}/convite/${token}`;
}

/** Link público de pagamento por Pix. */
export function payUrl(token: string): string {
  return `${appOrigin()}/pagar/${token}`;
}

/** Cadastro ou troca da chave Pix a partir da cobrança de um paciente: abre o formulário e, ao salvar, volta para ele. */
export function pixSetupHref(patientId: string): string {
  return `/configuracoes?paciente=${patientId}#receber`;
}
