// Acesso do paciente (convite e consentimentos) e destino depois de entrar.
import type { AppArea, Consent, ConsentKind, Invite } from "./domain";

/** Versão dos termos aceitos (LGPD e TCLE). Muda quando o texto muda. */
export const TERMS_VERSION = "1.0";

export type AccessStatus = "ativo" | "convite-pendente" | "convite-expirado" | "sem-convite" | "inativo";

export function accessStatus(patient: { active: boolean; invite: Pick<Invite, "status"> | null }): AccessStatus {
  if (!patient.active) return "inativo";
  const inv = patient.invite;
  if (!inv || inv.status === "revogado") return "sem-convite";
  if (inv.status === "aceito") return "ativo";
  if (inv.status === "expirado") return "convite-expirado";
  return "convite-pendente";
}

/** Consentimentos que faltam: LGPD sempre; TCLE no atendimento a distância. */
export function missingConsents(link: { consents: Pick<Consent, "kind">[]; remoteCare: boolean }): ConsentKind[] {
  const has = (k: ConsentKind) => link.consents.some((c) => c.kind === k);
  const out: ConsentKind[] = [];
  if (!has("lgpd")) out.push("lgpd");
  if (link.remoteCare && !has("tcle")) out.push("tcle");
  return out;
}

/** Falta o aceite LGPD ou, no atendimento a distância, o TCLE. Sem eles o paciente não entra na área dele. */
export function patientNeedsConsent(patient: { consents: Pick<Consent, "kind">[]; remoteCare: boolean }): boolean {
  return missingConsents(patient).length > 0;
}

/** Token do convite que ainda serve para dar o aceite (pendente ou já aceito), ou null. */
export function usableInviteToken(patient: { invite: Pick<Invite, "status" | "token"> | null }): string | null {
  const inv = patient.invite;
  return inv && (inv.status === "pendente" || inv.status === "aceito") ? inv.token : null;
}

/** O vínculo deixa entrar na área do paciente: ativo, convite aceito e nenhum consentimento faltando. */
export function canEnterPatientArea(link: { active: boolean; accepted: boolean; missingConsents: ConsentKind[] }): boolean {
  return link.active && link.accepted && link.missingConsents.length === 0;
}

/** Prefixos de caminho de cada área (o proxy usa para saber o que exige sessão). */
export const AREA_PREFIXES: Record<AppArea, string[]> = {
  nutritionist: ["/inicio", "/pacientes", "/planos", "/alimentos", "/modelos", "/mes", "/configuracoes"],
  patient: ["/p"],
};

/**
 * Caminho `next` aceito depois de entrar: interno (começa com "/" e não com "//"), sem esquema
 * e dentro de uma das áreas da pessoa, ou o convite (`/convite/<token>`), que vale para qualquer
 * pessoa logada. Qualquer outro caso devolve null (vai para o destino padrão).
 */
export function resolveNextPath(next: string | null | undefined, areas: AppArea[]): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  // O navegador remove tab e quebra de linha do endereço: ".\t." viraria ".." depois da conferência.
  if (/[\u0000-\u001f\u007f]/.test(next)) return null;
  if (/^\/[^/?#]*:/.test(next)) return null;
  const path = next.split(/[?#]/)[0] ?? "";
  // "." e ".." (também codificados, como %2e%2e) mudam o caminho depois da conferência do prefixo.
  if (path.split("/").some((segment) => /^(\.|%2e){1,2}$/i.test(segment))) return null;
  if (/^\/convite\/[^/]+$/.test(path)) return next;
  const ok = areas.some((area) => AREA_PREFIXES[area].some((prefix) => path === prefix || path.startsWith(`${prefix}/`)));
  return ok ? next : null;
}
