// Motivos de recusa da API de Orders do Mercado Pago (`status_detail` do pagamento) em mensagens próprias.
// O código ou o texto dele nunca vão para a tela.

export const CARD_NOT_ACCEPTED = "Não foi possível usar este cartão. Confira os dados e tente de novo, ou use outro cartão.";

const CHECK_DATA = "Confira os dados do cartão (número, validade e código de segurança) e tente de novo.";

const MESSAGES: Record<string, string> = {
  bad_filled_card_data: CHECK_DATA,
  invalid_card_token: CHECK_DATA,
  insufficient_amount: "O cartão não tem limite suficiente para este valor. Tente com outro cartão.",
  amount_limit_exceeded: "O valor passa do limite permitido para este cartão. Tente com outro cartão.",
  required_call_for_authorize: "O banco do cartão pediu que você autorize este pagamento. Fale com o banco e tente de novo.",
  card_disabled: "Este cartão está bloqueado para compras. Fale com o banco ou use outro cartão.",
  max_attempts_exceeded: "Você chegou ao limite de tentativas com este cartão. Use outro cartão.",
  processing_error: "Não conseguimos processar o pagamento agora. Tente de novo em instantes.",
};

/** Mensagem para um pagamento recusado. Motivo desconhecido ou ausente: a mensagem padrão. */
export function declineMessage(statusDetail: string | null): string {
  if (statusDetail && Object.hasOwn(MESSAGES, statusDetail)) return MESSAGES[statusDetail]!;
  return "O pagamento não foi aprovado. Tente com outro cartão.";
}
