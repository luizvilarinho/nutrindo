export type InAppBrowser = "instagram" | "facebook" | "whatsapp";

/**
 * Navegador embutido de rede social, pelo user agent. Nele o login com Google é bloqueado
 * e o link do e-mail abre em outro lugar: a tela orienta a abrir no navegador.
 */
export function inAppBrowser(userAgent: string | null | undefined): InAppBrowser | null {
  if (!userAgent) return null;
  if (/\bInstagram\b/i.test(userAgent)) return "instagram";
  if (/\bFBAN\/|\bFBAV\/|\bFB_IAB\//i.test(userAgent)) return "facebook";
  if (/\bWhatsApp\//i.test(userAgent)) return "whatsapp";
  return null;
}
