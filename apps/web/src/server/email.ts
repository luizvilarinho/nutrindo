import "server-only";
import type { EmailSender } from "@nutrindo/api";
import nodemailer, { type Transporter } from "nodemailer";

let sender: EmailSender | null | undefined;

/** Envio de e-mail do app por SMTP (`SMTP_URL`, `EMAIL_FROM`). Sem `SMTP_URL`, null: convite só por link. */
export function getEmailSender(): EmailSender | null {
  if (sender !== undefined) return sender;
  const url = process.env.SMTP_URL;
  if (!url) return (sender = null);
  const from = process.env.EMAIL_FROM ?? "Nutrindo <nao-responda@nutrindo.app.br>";
  const transport: Transporter = nodemailer.createTransport(url);
  sender = {
    async send(msg) {
      await transport.sendMail({ from, ...msg });
    },
  };
  return sender;
}
