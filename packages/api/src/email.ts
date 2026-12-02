/** Envio de e-mail do app (convites). Quem monta o contexto escolhe a implementação. */
export type EmailSender = {
  send(msg: { to: string; subject: string; text: string; html: string }): Promise<void>;
};
