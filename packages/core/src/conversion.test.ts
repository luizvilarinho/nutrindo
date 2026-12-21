import { describe, expect, it } from "vitest";
import {
  CONVERSION_EVENT_NAMES,
  conversionPayload,
  DIRECT_ORIGIN,
  normalizeUtm,
  originFromParams,
  originLabel,
  parseOrigin,
  type ConversionEvent,
} from "./conversion";

const NOW = new Date("2026-12-21T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

/** Query string como o navegador lê (o core não tem `URLSearchParams` nos tipos). */
function params(query: string) {
  const entries = query
    .split("&")
    .filter(Boolean)
    .map((pair) => pair.split("=").map((part) => decodeURIComponent(part)) as [string, string]);
  return { get: (name: string) => entries.find(([key]) => key === name)?.[1] ?? null };
}

describe("normalização das UTMs", () => {
  it("minúsculas, sem acento e só [a-z0-9_-]", () => {
    expect(normalizeUtm("Instagram")).toBe("instagram");
    expect(normalizeUtm("Campanha Nutri Dezembro")).toBe("campanha_nutri_dezembro");
    expect(normalizeUtm("Nutrição — Vídeo 1")).toBe("nutricao_video_1");
    expect(normalizeUtm("  paid-social  ")).toBe("paid-social");
  });

  it("descarta vazio, só símbolos, longo demais e o que não é texto", () => {
    expect(normalizeUtm("")).toBeNull();
    expect(normalizeUtm("<script>")).toBe("script");
    expect(normalizeUtm("!!!")).toBeNull();
    expect(normalizeUtm("a".repeat(501))).toBeNull();
    expect(normalizeUtm(null)).toBeNull();
    expect(normalizeUtm(42)).toBeNull();
  });

  it("corta em 64 caracteres", () => {
    expect(normalizeUtm("x".repeat(200))).toHaveLength(64);
  });
});

describe("captura da origem", () => {
  it("lê as quatro UTMs da URL, normalizadas, com a hora da captura", () => {
    const query = params("utm_source=Instagram&utm_medium=Paid%20Social&utm_campaign=Dezembro&utm_content=Vídeo%201&email=a@b.com");
    expect(originFromParams(query, NOW)).toEqual({
      source: "instagram",
      medium: "paid_social",
      campaign: "dezembro",
      content: "video_1",
      capturedAt: NOW.toISOString(),
    });
  });

  it("sem utm_source válido não há origem", () => {
    expect(originFromParams(params("utm_campaign=dezembro"), NOW)).toBeNull();
    expect(originFromParams(params("utm_source=%20%20"), NOW)).toBeNull();
    expect(originFromParams(params(""), NOW)).toBeNull();
  });

  it("a origem recebida é normalizada de novo e vale por 30 dias", () => {
    const input = { source: "Instagram", medium: null, campaign: "Black Friday", content: undefined, capturedAt: new Date(NOW.getTime() - 29 * DAY).toISOString() };
    expect(parseOrigin(input, NOW)).toEqual({
      source: "instagram",
      medium: null,
      campaign: "black_friday",
      content: null,
      capturedAt: new Date(NOW.getTime() - 29 * DAY),
    });
    expect(parseOrigin({ ...input, capturedAt: new Date(NOW.getTime() - 31 * DAY).toISOString() }, NOW)).toBeNull();
    expect(parseOrigin({ ...input, capturedAt: new Date(NOW.getTime() + DAY).toISOString() }, NOW)).toBeNull();
  });

  it("origem malformada é descartada", () => {
    expect(parseOrigin(null, NOW)).toBeNull();
    expect(parseOrigin({ source: "instagram", capturedAt: "ontem" }, NOW)).toBeNull();
    expect(parseOrigin({ source: "!!!", capturedAt: NOW.toISOString() }, NOW)).toBeNull();
    expect(parseOrigin({ source: "x".repeat(600), capturedAt: NOW.toISOString() }, NOW)).toBeNull();
  });

  it("origem dos eventos: utm_source ou direto", () => {
    expect(originLabel("instagram")).toBe("instagram");
    expect(originLabel(null)).toBe(DIRECT_ORIGIN);
    expect(originLabel("")).toBe(DIRECT_ORIGIN);
  });
});

describe("eventos de conversão", () => {
  it("lista fechada com os 7 eventos", () => {
    expect(CONVERSION_EVENT_NAMES.sort()).toEqual(
      ["ativacao", "assinatura_paga", "cadastro_confirmado", "cadastro_enviado", "checkout_aberto", "cta_clicado", "faixa_alterada"].sort(),
    );
  });

  it("no máximo 2 propriedades por evento", () => {
    const samples: ConversionEvent[] = [
      { name: "cta_clicado", props: { posicao: "topo", origem: "instagram" } },
      { name: "cadastro_enviado", props: { origem: "direto" } },
      { name: "cadastro_confirmado", props: { origem: "instagram" } },
      { name: "ativacao", props: { tipo: "plano", origem: "instagram" } },
      { name: "checkout_aberto", props: { faixa: "essencial" } },
      { name: "assinatura_paga", props: { faixa: "profissional", origem: "instagram" } },
      { name: "faixa_alterada", props: { faixa: "profissional" } },
    ];
    for (const event of samples) {
      const payload = conversionPayload(event);
      expect(payload?.name).toBe(event.name);
      expect(Object.keys(payload!.props).length).toBeLessThanOrEqual(2);
    }
  });

  it("propriedade fora da lista (e-mail, id, nome) nunca sai", () => {
    const event = {
      name: "assinatura_paga",
      props: { faixa: "essencial", origem: "instagram", email: "ana@exemplo.com", nutritionistId: "0b8c...", nome: "Ana" },
    } as unknown as ConversionEvent;
    expect(conversionPayload(event)).toEqual({ name: "assinatura_paga", props: { faixa: "essencial", origem: "instagram" } });
  });

  it("valor fora da lista fechada derruba o evento; origem é normalizada", () => {
    expect(conversionPayload({ name: "checkout_aberto", props: { faixa: "premium" } } as unknown as ConversionEvent)).toBeNull();
    expect(conversionPayload({ name: "ativacao", props: { tipo: "paciente", origem: "Instagram Stories" } })).toEqual({
      name: "ativacao",
      props: { tipo: "paciente", origem: "instagram_stories" },
    });
    expect(conversionPayload({ name: "ativacao", props: { tipo: "paciente", origem: "" } })).toEqual({
      name: "ativacao",
      props: { tipo: "paciente", origem: "direto" },
    });
    expect(conversionPayload({ name: "evento_novo", props: {} } as unknown as ConversionEvent)).toBeNull();
  });
});
