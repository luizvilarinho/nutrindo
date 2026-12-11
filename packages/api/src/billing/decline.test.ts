import { describe, expect, it } from "vitest";
import { declineMessage } from "./decline";

const DEFAULT = "O pagamento não foi aprovado. Tente com outro cartão.";

describe("declineMessage", () => {
  it("dados do cartão errados pedem para conferir", () => {
    for (const code of ["bad_filled_card_data", "invalid_card_token"]) {
      expect(declineMessage(code)).toBe("Confira os dados do cartão (número, validade e código de segurança) e tente de novo.");
    }
  });

  it("cada motivo conhecido tem a sua mensagem", () => {
    expect(declineMessage("insufficient_amount")).toBe("O cartão não tem limite suficiente para este valor. Tente com outro cartão.");
    expect(declineMessage("amount_limit_exceeded")).toContain("limite permitido");
    expect(declineMessage("required_call_for_authorize")).toContain("Fale com o banco");
    expect(declineMessage("card_disabled")).toContain("bloqueado");
    expect(declineMessage("max_attempts_exceeded")).toContain("limite de tentativas");
    expect(declineMessage("processing_error")).toContain("Tente de novo em instantes");
  });

  it("motivo desconhecido, ausente, da API antiga ou do protótipo cai na mensagem padrão, sem repassar o código", () => {
    for (const code of ["high_risk", "rejected_by_issuer", "invalid_installments", "cc_rejected_insufficient_amount", "constructor", "", null]) {
      expect(declineMessage(code)).toBe(DEFAULT);
    }
  });
});
