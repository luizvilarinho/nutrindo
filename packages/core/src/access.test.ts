import { describe, expect, it } from "vitest";
import { accessStatus, canEnterPatientArea, missingConsents, patientNeedsConsent, resolveNextPath, usableInviteToken } from "./access";
import { addDays, addMonths, ageFromBirth, daysBetween, monthDays, timeIn, todayIn, toMonthIn } from "./dates";
import { inAppBrowser } from "./in-app-browser";

describe("acesso do paciente", () => {
  const invite = (status: "pendente" | "aceito" | "expirado" | "revogado") => ({ status, token: "tk" });

  it("situação do acesso", () => {
    expect(accessStatus({ active: false, invite: invite("aceito") })).toBe("inativo");
    expect(accessStatus({ active: true, invite: null })).toBe("sem-convite");
    expect(accessStatus({ active: true, invite: invite("revogado") })).toBe("sem-convite");
    expect(accessStatus({ active: true, invite: invite("aceito") })).toBe("ativo");
    expect(accessStatus({ active: true, invite: invite("expirado") })).toBe("convite-expirado");
    expect(accessStatus({ active: true, invite: invite("pendente") })).toBe("convite-pendente");
  });

  it("consentimentos e entrada na área", () => {
    expect(missingConsents({ consents: [], remoteCare: true })).toEqual(["lgpd", "tcle"]);
    expect(missingConsents({ consents: [{ kind: "lgpd" }], remoteCare: false })).toEqual([]);
    expect(patientNeedsConsent({ consents: [{ kind: "lgpd" }], remoteCare: true })).toBe(true);
    expect(usableInviteToken({ invite: invite("aceito") })).toBe("tk");
    expect(usableInviteToken({ invite: invite("revogado") })).toBeNull();
    expect(canEnterPatientArea({ active: true, accepted: true, missingConsents: [] })).toBe(true);
    expect(canEnterPatientArea({ active: true, accepted: true, missingConsents: ["tcle"] })).toBe(false);
    expect(canEnterPatientArea({ active: false, accepted: true, missingConsents: [] })).toBe(false);
  });
});

describe("resolveNextPath", () => {
  it("recusa destino externo, com // ou com esquema", () => {
    expect(resolveNextPath("https://exemplo.com/inicio", ["nutritionist"])).toBeNull();
    expect(resolveNextPath("//exemplo.com/inicio", ["nutritionist"])).toBeNull();
    expect(resolveNextPath("/\\exemplo.com", ["nutritionist"])).toBeNull();
    expect(resolveNextPath("javascript:alert(1)", ["nutritionist"])).toBeNull();
    expect(resolveNextPath(null, ["nutritionist"])).toBeNull();
  });

  it("recusa caminho de outra área", () => {
    expect(resolveNextPath("/p/hoje", ["nutritionist"])).toBeNull();
    expect(resolveNextPath("/inicio", ["patient"])).toBeNull();
    expect(resolveNextPath("/pacientesx", ["nutritionist"])).toBeNull();
    expect(resolveNextPath("/mesa", ["nutritionist"])).toBeNull();
  });

  it("recusa caminho com . ou .. (também codificados) depois do prefixo", () => {
    expect(resolveNextPath("/inicio/..//exemplo.com", ["nutritionist"])).toBeNull();
    expect(resolveNextPath("/p/%2e%2e/%2E%2E//exemplo.com", ["patient"])).toBeNull();
    expect(resolveNextPath("/p/./hoje", ["patient"])).toBeNull();
    expect(resolveNextPath("/convite/..", [])).toBeNull();
    expect(resolveNextPath("/inicio/.\t.//exemplo.com", ["nutritionist"])).toBeNull();
  });

  it("aceita caminho interno da área", () => {
    expect(resolveNextPath("/pacientes/abc?aba=planos", ["nutritionist"])).toBe("/pacientes/abc?aba=planos");
    expect(resolveNextPath("/mes?mes=2026-12", ["nutritionist"])).toBe("/mes?mes=2026-12");
    expect(resolveNextPath("/p/hoje", ["patient"])).toBe("/p/hoje");
    expect(resolveNextPath("/inicio", ["patient", "nutritionist"])).toBe("/inicio");
  });

  it("aceita o convite para qualquer pessoa logada, mesmo sem área", () => {
    expect(resolveNextPath("/convite/abc123", [])).toBe("/convite/abc123");
    expect(resolveNextPath("/convite/abc123", ["nutritionist"])).toBe("/convite/abc123");
    expect(resolveNextPath("/convite", [])).toBeNull();
    expect(resolveNextPath("/convitex/abc", ["patient"])).toBeNull();
  });
});

describe("navegador embutido", () => {
  it("reconhece Instagram, Facebook e WhatsApp", () => {
    expect(inAppBrowser("Mozilla/5.0 (iPhone) AppleWebKit Mobile/15E148 Instagram 312.0.0.0")).toBe("instagram");
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14) [FB_IAB/FB4A;FBAV/450.0.0.0;]")).toBe("facebook");
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14) WhatsApp/2.24.1")).toBe("whatsapp");
    expect(inAppBrowser("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36")).toBeNull();
    expect(inAppBrowser(null)).toBeNull();
  });
});

describe("datas no fuso de São Paulo", () => {
  const TZ = "America/Sao_Paulo";
  const now = new Date("2026-12-02T02:30:00Z");

  it("hoje e hora respeitam a virada do dia em São Paulo", () => {
    expect(todayIn(TZ, now)).toBe("2026-12-01");
    expect(timeIn(now, TZ)).toBe("23:30");
    expect(todayIn("UTC", now)).toBe("2026-12-02");
  });

  it("contas de dias, idade e meses", () => {
    expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-11-25", "2026-12-01")).toBe(6);
    expect(ageFromBirth("1990-12-02", now, TZ)).toBe(35);
    expect(ageFromBirth("1990-12-01", now, TZ)).toBe(36);
    expect(ageFromBirth(null, now, TZ)).toBeNull();
    expect(monthDays("2026-02")).toHaveLength(28);
    expect(monthDays("2026-12").at(-1)).toBe("2026-12-31");
  });

  it("soma meses, com virada de ano", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2026-03", 0)).toBe("2026-03");
    expect(addMonths("2026-03", -14)).toBe("2025-01");
    expect(() => addMonths("2026-1", 1)).toThrow(RangeError);
  });

  it("mês do instante respeita a virada em São Paulo", () => {
    expect(toMonthIn(new Date("2026-04-01T02:59:00Z"), TZ)).toBe("2026-03");
    expect(toMonthIn(new Date("2026-04-01T03:00:00Z"), TZ)).toBe("2026-04");
  });
});
