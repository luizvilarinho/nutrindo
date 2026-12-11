// Motivos de recusa do Mercado Pago (`status_detail`) em mensagens próprias. O código ou o texto dele
// nunca vão para a tela.

export const CARD_NOT_ACCEPTED = "Não foi possível usar este cartão. Confira os dados e tente de novo, ou use outro cartão.";

const CHECK_DATA = "Confira os dados do cartão (número, validade e código de segurança) e tente de novo.";

const MESSAGES: Record<string, string> = {
  cc_rejected_bad_filled_card_number: CHECK_DATA,
  cc_rejected_bad_filled_date: CHECK_DATA,
  cc_rejected_bad_filled_security_code: CHECK_DATA,
  cc_rejected_bad_filled_other: CHECK_DATA,
  cc_rejected_insufficient_amount: "O cartão não tem limite suficiente para este valor. Tente com outro cartão.",
  cc_rejected_call_for_authorize: "O banco do cartão pediu que você autorize este pagamento. Fale com o banco e tente de novo.",
  cc_rejected_card_disabled: "Este cartão está bloqueado para compras. Fale com o banco ou use outro cartão.",
  cc_rejected_duplicated_payment: "Você acabou de fazer um pagamento igual. Se precisar pagar de novo, use outro cartão.",
  cc_rejected_max_attempts: "Você chegou ao limite de tentativas com este cartão. Use outro cartão.",
  cc_rejected_3ds_mandatory: "Este cartão pede uma confirmação do banco que ainda não aceitamos. Use outro cartão ou pague com Pix.",
  cc_rejected_card_type_not_allowed: "A função crédito deste cartão não está habilitada. Use outro cartão.",
};

/** Mensagem para um pagamento recusado. Motivo desconhecido ou ausente: a mensagem padrão. */
export function declineMessage(statusDetail: string | null): string {
  if (statusDetail && Object.hasOwn(MESSAGES, statusDetail)) return MESSAGES[statusDetail]!;
  return "O pagamento não foi aprovado. Tente com outro cartão.";
}
