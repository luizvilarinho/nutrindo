import { MessageCircle } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonClasses } from "@/components/ui/button";
import { firstName, fmtDateShort } from "@/lib/format";
import { whatsappUrl } from "@/lib/whatsapp";
import { planEnd } from "@nutrindo/core";

type Props = {
  endsOn: string | null;
  /** Hoje ("AAAA-MM-DD"), no fuso do app. */
  today: string;
  patientName: string;
  nutritionistName: string;
  nutritionistPhone: string | null;
};

/** Aviso de fim do plano, a partir de uma semana antes: marcar a próxima consulta pelo WhatsApp. */
export function PlanEndNotice({ endsOn, today, patientName, nutritionistName, nutritionistPhone }: Props) {
  const end = planEnd(endsOn, today);
  if (!endsOn || !end) return null;
  const nutri = firstName(nutritionistName);
  const date = fmtDateShort(endsOn);
  const book = `Marque a próxima consulta com ${nutri} para continuar o acompanhamento.`;
  const [title, text] =
    end.state === "ended"
      ? [`Seu plano terminou em ${date}`, `Marque uma nova consulta com ${nutri}. Até lá, seu plano continua aqui.`]
      : end.state === "today"
        ? ["Seu plano termina hoje", book]
        : end.daysLeft === 1
          ? ["Seu plano termina amanhã", book]
          : [`Seu plano vai até ${date}`, `Faltam ${end.daysLeft} dias. ${book}`];
  const message = `Olá, ${nutri}! Aqui é ${firstName(patientName)}. Meu plano alimentar no Nutrindo ${end.state === "ended" ? "terminou" : "termina"} em ${date} e quero marcar uma nova consulta.`;
  // Sem telefone completo, o WhatsApp pediria para escolher um contato: fica só o aviso.
  const hasPhone = (nutritionistPhone ?? "").replace(/\D/g, "").length >= 10;

  return (
    <Alert tone="info" title={title} className="py-4 sm:flex-col sm:items-stretch">
      <p>{text}</p>
      {hasPhone && (
        <a
          href={whatsappUrl(nutritionistPhone, message)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses("primary", "md", "mt-4")}
        >
          <MessageCircle aria-hidden="true" className="size-4" />
          Marcar consulta no WhatsApp
        </a>
      )}
    </Alert>
  );
}
