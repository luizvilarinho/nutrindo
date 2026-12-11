import { describe, expect, it } from "vitest";
import { maskProviderText, providerErrorLine } from "./provider-log";

describe("maskProviderText", () => {
  it("mascara e-mails, inclusive de usuário de teste", () => {
    expect(maskProviderText("payer_email nutri.silva+1@gmail.com is invalid")).toBe("payer_email [e-mail] is invalid");
    expect(maskProviderText("Payer test_user_123456@testuser.com and collector")).toBe("Payer [e-mail] and collector");
  });

  it("mascara sequências de 6 ou mais dígitos, com ou sem separador", () => {
    expect(maskProviderText("card 5480832801033311 rejected")).toBe("card [número] rejected");
    expect(maskProviderText("card 5480 8328 0103 3311 rejected")).toBe("card [número] rejected");
    expect(maskProviderText("CPF 123.456.789-09 inválido")).toBe("CPF [número] inválido");
    expect(maskProviderText("user 1234567890")).toBe("user [número]");
  });

  it("mantém números curtos e o texto do erro", () => {
    expect(maskProviderText("Both payer and collector must be real or test users")).toBe("Both payer and collector must be real or test users");
    expect(maskProviderText("status 400, code 2034, amount 65.00")).toBe("status 400, code 2034, amount 65.00");
  });

  it("mascara tokens (cartão e access token)", () => {
    expect(maskProviderText("card_token_id ff8080814c11e237014c1ff593b57b4d not found")).toBe("card_token_id [token] not found");
    expect(maskProviderText("token APP_USR-1234567890123456-121110-abcdef0123456789abcdef0123456789-123456789 bad")).toBe("token [token] bad");
  });

  it("limita o tamanho", () => {
    const masked = maskProviderText("a ".repeat(400));
    expect(masked).toHaveLength(301);
    expect(masked.endsWith("…")).toBe(true);
  });
});

describe("providerErrorLine", () => {
  it("traz operação, status, classe, códigos e mensagem mascarada", () => {
    const line = providerErrorLine("criar assinatura", {
      name: "MPBadRequestError",
      status: 400,
      message: "Invalid payer_email nutri@exemplo.com",
      causes: [{ code: 2034, description: "Invalid users involved" }, { code: "invalid_email", description: "x@y.com" }, "texto solto", null],
    });
    expect(line).toBe(
      "Mercado Pago: criar assinatura falhou; HTTP 400; MPBadRequestError; causas: 2034 Invalid users involved | invalid_email [e-mail]; mensagem: Invalid payer_email [e-mail]",
    );
  });

  it("sem resposta da API (rede) e sem causas", () => {
    expect(providerErrorLine("consultar assinatura", { name: "MPConnectionError", status: 0, message: "timeout", causes: [] })).toBe(
      "Mercado Pago: consultar assinatura falhou; HTTP sem resposta; MPConnectionError; causas: nenhuma; mensagem: timeout",
    );
  });

  it("mensagem com o corpo serializado (sem `message`) também sai mascarada", () => {
    const line = providerErrorLine("cobrar cartão", {
      name: "MercadoPagoError",
      status: 400,
      message: JSON.stringify({ error: "bad_request", payer: { email: "a@b.com", identification: { number: "12345678909" } } }),
      causes: [],
    });
    expect(line).not.toContain("a@b.com");
    expect(line).not.toContain("12345678909");
    expect(line).toContain("bad_request");
  });
});
