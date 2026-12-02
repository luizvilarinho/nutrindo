import { firstName } from "./format";
import { appOrigin, inviteUrl } from "./links";

/** Link do WhatsApp. Sem telefone, abre o WhatsApp para escolher o contato. */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  const query = `?text=${encodeURIComponent(text)}`;
  if (digits.length === 10 || digits.length === 11) return `https://wa.me/55${digits}${query}`;
  if (digits.length > 11) return `https://wa.me/${digits}${query}`;
  return `https://wa.me/${query}`;
}

/** Mensagem de envio do plano publicado. */
export function planShareText(patient: { name: string }, nutritionistName: string): string {
  return `Olá, ${firstName(patient.name)}! Seu novo plano alimentar está no Nutrindo: ${appOrigin()}/p/plano. Para abrir, entre com o seu e-mail. ${nutritionistName}`;
}

/** Mensagem do convite com o link de aceite. */
export function inviteShareText(patient: { name: string }, nutritionistName: string, token: string): string {
  return `Olá, ${firstName(patient.name)}! ${nutritionistName} convidou você para acompanhar seu plano alimentar no Nutrindo: ${inviteUrl(token)}`;
}

/** Mensagem genérica, quando o paciente ainda não tem plano. */
export function genericShareText(patient: { name: string }, nutritionistName: string): string {
  return `Olá, ${firstName(patient.name)}! Aqui é ${nutritionistName}.`;
}
