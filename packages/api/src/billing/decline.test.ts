import { describe, expect, it } from "vitest";
import { declineMessage } from "./decline";

const DEFAULT = "O pagamento não foi aprovado. Tente com outro cartão.";

describe("declineMessage", () => {
  it("dados do cartão errados pedem para conferir", () => {
    for (const code of ["cc_rejected_bad_filled_card_number", "cc_rejected_bad_filled_date", "cc_rejected_bad_filled_security_code", "cc_rejected_bad_filled_other"]) {
      expect(declineMessage(code)).toBe("Confira os dados do cartão (número, validade e código de segurança) e tente de novo.");
    }
  });

  it("cada motivo conhecido tem a sua mensagem", () => {
    expect(declineMessage("cc_rejected_insufficient_amount")).toBe("O cartão não tem limite suficiente para este valor. Tente com outro cartão.");
    expect(declineMessage("cc_rejected_call_for_authorize")).toContain("Fale com o banco");
    expect(declineMessage("cc_rejected_card_disabled")).toContain("bloqueado");
    expect(declineMessage("cc_rejected_duplicated_payment")).toContain("pagamento igual");
    expect(declineMessage("cc_rejected_max_attempts")).toContain("limite de tentativas");
    expect(declineMessage("cc_rejected_3ds_mandatory")).toContain("pague com Pix");
    expect(declineMessage("cc_rejected_card_type_not_allowed")).toContain("função crédito");
  });

  it("motivo desconhecido, ausente ou do protótipo cai na mensagem padrão, sem repassar o código", () => {
    for (const code of ["cc_rejected_high_risk", "cc_rejected_blacklist", "rejected_by_bank", "cc_rejected_other_reason", "constructor", "", null]) {
      expect(declineMessage(code)).toBe(DEFAULT);
    }
  });
});
