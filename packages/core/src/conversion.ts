// Eventos de conversão (Vercel Web Analytics) e origem do cadastro (UTMs do anúncio). A lista fechada dos
// eventos e a normalização ficam aqui: o web (navegador e servidor) e a API seguem as mesmas regras.

import { z } from "zod";
import { PLAN_IDS, type PlanId } from "./billing";

/** Origem de quem não veio de um link com UTM (ou da conta anterior à captura). */
export const DIRECT_ORIGIN = "direto";

/** Por quanto tempo a origem guardada no navegador vale. */
export const ORIGIN_MAX_AGE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Folga para o relógio do navegador adiantado. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const UTM_MAX_LENGTH = 64;
/** Acima disso o valor é descartado sem normalizar (não é um parâmetro de anúncio). */
const UTM_RAW_MAX_LENGTH = 500;

/**
 * Valor de UTM vindo da URL (entrada não confiável): sem acento, minúsculas, só `[a-z0-9_-]` (o resto vira
 * `_`), até 64 caracteres. Vazio, longo demais ou que não é texto: null (descartado).
 */
export function normalizeUtm(value: unknown): string | null {
  if (typeof value !== "string" || value.length > UTM_RAW_MAX_LENGTH) return null;
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, UTM_MAX_LENGTH)
    .replace(/^[_-]+|[_-]+$/g, "");
  return normalized || null;
}

/** Origem do cadastro, já normalizada. */
export type AcquisitionOrigin = {
  source: string;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  capturedAt: Date;
};

/** Origem como o navegador guarda e manda no onboarding (a API normaliza de novo). */
export const acquisitionOriginInputSchema = z.object({
  source: z.string().max(UTM_RAW_MAX_LENGTH),
  medium: z.string().max(UTM_RAW_MAX_LENGTH).nullish(),
  campaign: z.string().max(UTM_RAW_MAX_LENGTH).nullish(),
  content: z.string().max(UTM_RAW_MAX_LENGTH).nullish(),
  capturedAt: z.iso.datetime(),
});

export type AcquisitionOriginInput = z.infer<typeof acquisitionOriginInputSchema>;

export function isOriginFresh(capturedAt: Date, now: Date): boolean {
  const age = now.getTime() - capturedAt.getTime();
  return Number.isFinite(age) && age >= -CLOCK_SKEW_MS && age <= ORIGIN_MAX_AGE_DAYS * DAY_MS;
}

/** UTMs da URL. Sem `utm_source` válido não há origem (a guardada antes continua valendo). */
export function originFromParams(params: { get(name: string): string | null }, now: Date): AcquisitionOriginInput | null {
  const source = normalizeUtm(params.get("utm_source"));
  if (!source) return null;
  return {
    source,
    medium: normalizeUtm(params.get("utm_medium")),
    campaign: normalizeUtm(params.get("utm_campaign")),
    content: normalizeUtm(params.get("utm_content")),
    capturedAt: now.toISOString(),
  };
}

/** Origem recebida (do navegador ou do cadastro) pronta para gravar; null se inválida ou com mais de 30 dias. */
export function parseOrigin(input: unknown, now: Date): AcquisitionOrigin | null {
  const parsed = acquisitionOriginInputSchema.safeParse(input);
  if (!parsed.success) return null;
  const source = normalizeUtm(parsed.data.source);
  const capturedAt = new Date(parsed.data.capturedAt);
  if (!source || !isOriginFresh(capturedAt, now)) return null;
  return {
    source,
    medium: normalizeUtm(parsed.data.medium),
    campaign: normalizeUtm(parsed.data.campaign),
    content: normalizeUtm(parsed.data.content),
    capturedAt,
  };
}

/** Valor da propriedade `origem` dos eventos: o `utm_source` normalizado ou `direto`. */
export function originLabel(source: string | null | undefined): string {
  return normalizeUtm(source) ?? DIRECT_ORIGIN;
}

export const CTA_POSITIONS = ["topo", "recursos", "planos", "final"] as const;
export const ACTIVATION_TYPES = ["paciente", "plano"] as const;

export type CtaPosition = (typeof CTA_POSITIONS)[number];
export type ActivationType = (typeof ACTIVATION_TYPES)[number];

/**
 * Lista fechada dos eventos de conversão. No máximo 2 propriedades por evento (limite do plano Pro da
 * Vercel), só com valores de listas fechadas ou normalizados: nunca e-mail, nome, id ou dado de saúde.
 * Os de cadastro são só de nutricionista: paciente entra por convite e não faz parte do funil de aquisição.
 */
export type ConversionEvent =
  | { name: "cta_clicado"; props: { posicao: CtaPosition; origem: string } }
  | { name: "cadastro_enviado"; props: { origem: string } }
  | { name: "cadastro_confirmado"; props: { origem: string } }
  | { name: "ativacao"; props: { tipo: ActivationType; origem: string } }
  | { name: "checkout_aberto"; props: { faixa: PlanId } }
  | { name: "assinatura_paga"; props: { faixa: PlanId; origem: string } }
  | { name: "faixa_alterada"; props: { faixa: PlanId } };

export type ConversionEventName = ConversionEvent["name"];

/** Eventos disparados no navegador; os outros saem do servidor, depois de gravada a mudança. */
export type ClientConversionEvent = Extract<ConversionEvent, { name: "cta_clicado" | "cadastro_enviado" | "checkout_aberto" }>;
export type ServerConversionEvent = Exclude<ConversionEvent, ClientConversionEvent>;

type PropCheck = (value: unknown) => string | null;

function oneOf(values: readonly string[]): PropCheck {
  return (value) => (typeof value === "string" && values.includes(value) ? value : null);
}

const origem: PropCheck = (value) => originLabel(typeof value === "string" ? value : null);

/** Propriedades aceitas por evento e a conferência de cada valor. */
const EVENT_PROPS: { [E in ConversionEvent as E["name"]]: Record<keyof E["props"], PropCheck> } = {
  cta_clicado: { posicao: oneOf(CTA_POSITIONS), origem },
  cadastro_enviado: { origem },
  cadastro_confirmado: { origem },
  ativacao: { tipo: oneOf(ACTIVATION_TYPES), origem },
  checkout_aberto: { faixa: oneOf(PLAN_IDS) },
  assinatura_paga: { faixa: oneOf(PLAN_IDS), origem },
  faixa_alterada: { faixa: oneOf(PLAN_IDS) },
};

export const CONVERSION_EVENT_NAMES = Object.keys(EVENT_PROPS) as ConversionEventName[];

/**
 * O que vai para o `track`: só o nome da lista e as propriedades previstas, conferidas de novo (o que vier a
 * mais fica de fora). Valor fora da lista: null, e o evento não é enviado.
 */
export function conversionPayload(event: ConversionEvent): { name: ConversionEventName; props: Record<string, string> } | null {
  const checks: Record<string, PropCheck> | undefined = EVENT_PROPS[event.name];
  if (!checks) return null;
  const source = event.props as Record<string, unknown>;
  const props: Record<string, string> = {};
  for (const [key, check] of Object.entries(checks)) {
    const value = check(source[key]);
    if (value === null) return null;
    props[key] = value;
  }
  return { name: event.name, props };
}
