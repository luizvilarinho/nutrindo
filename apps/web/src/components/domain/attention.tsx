import { Eye, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { firstName, fmtDateShort, fmtNumber, fmtPercent, plural } from "@/lib/format";
import { appOrigin, inviteUrl } from "@/lib/links";
import { accessStatus, type Adherence, type AttentionEntry, type AttentionReason, type Invite, type Patient } from "@nutrindo/core";

/** O que o selo, a linha e a mensagem leem do paciente. */
type AttentionPatient = Pick<Patient, "name" | "active"> & { invite: Pick<Invite, "status" | "token"> | null };

/** Selo do motivo de atenção (lista de pacientes e Início). */
export function attentionBadge({ reason, value }: { reason: AttentionReason; value: number }): ReactNode {
  switch (reason) {
    case "sem-checkin":
      return (
        <Badge tone="warning" icon={TriangleAlert}>
          Sem check-in há {plural(value, "dia", "dias")}
        </Badge>
      );
    case "pouco-registro":
      return <Badge tone="warning">Pouco registro: {fmtPercent(value)} em 7 dias</Badge>;
    case "adesao-baixa":
      return (
        <Badge tone="warning" title="Em parte conta como meia">
          Seguidas {fmtPercent(value)} em 7 dias
        </Badge>
      );
    case "nao-lido":
      return (
        <Badge tone="info" icon={Eye}>
          Ainda não abriu o plano
        </Badge>
      );
    case "convite-pendente":
      return <Badge tone="neutral">Convite pendente</Badge>;
    default:
      return <Badge tone="warning">Convite expirado</Badge>;
  }
}

/** Linha de apoio e selo do motivo de atenção (Início). `a7`: adesão de 7 dias do paciente. */
export function attentionDetail(entry: AttentionEntry<AttentionPatient>, a7: Adherence): { line: string; badge: ReactNode } {
  const { reason, since } = entry;
  switch (reason) {
    case "sem-checkin":
      return {
        line: since ? `Último check-in em ${fmtDateShort(since)}` : "Nenhum check-in desde a leitura do plano",
        badge: attentionBadge(entry),
      };
    case "pouco-registro": {
      const a = a7;
      return {
        line: `${fmtNumber(a.checkIns)} de ${plural(a.expected, "refeição prevista registrada", "refeições previstas registradas")}`,
        badge: attentionBadge(entry),
      };
    }
    case "adesao-baixa": {
      const a = a7;
      return {
        line: `${fmtNumber(a.followed)} seguidas e ${fmtNumber(a.partial)} em parte de ${plural(a.checkIns, "registrada", "registradas")}`,
        badge: attentionBadge(entry),
      };
    }
    case "nao-lido":
      return {
        line: since ? `Plano publicado em ${fmtDateShort(since)}` : "Plano publicado",
        badge: attentionBadge(entry),
      };
    case "convite-pendente":
      return {
        line: since ? `Convite enviado em ${fmtDateShort(since)}` : "Convite enviado",
        badge: attentionBadge(entry),
      };
    default:
      return {
        line: since ? `Convite enviado em ${fmtDateShort(since)}` : "Convite enviado",
        badge: attentionBadge(entry),
      };
  }
}

/** Mensagem pronta de WhatsApp por motivo, sem tom de cobrança. Convite pendente usa o link do convite. */
export function attentionMessage(entry: AttentionEntry<AttentionPatient>, nutritionistName: string): string {
  const { patient, reason } = entry;
  const name = firstName(patient.name);
  const invite = patient.invite;
  const inviteLink = invite?.status === "pendente" ? inviteUrl(invite.token) : null;
  switch (reason) {
    case "sem-checkin":
      return `Oi, ${name}! Faz alguns dias que não vejo seus registros. Está tudo bem? Posso ajudar com alguma refeição?`;
    case "pouco-registro":
      return `Oi, ${name}! Vi poucos registros nos últimos dias. Se algo no plano estiver difícil, me conta que a gente ajusta.`;
    case "adesao-baixa":
      return `Oi, ${name}! Como estão as refeições do plano? Se alguma estiver difícil de seguir, me conta que a gente ajusta.`;
    case "nao-lido":
      if (accessStatus(patient) !== "ativo" && inviteLink) {
        return `Oi, ${name}! Seu plano novo já está no Nutrindo. Para abrir, aceite o convite neste link: ${inviteLink}`;
      }
      return `Oi, ${name}! Seu plano novo já está no Nutrindo: ${appOrigin()}/p/plano. Conseguiu abrir?`;
    case "convite-pendente":
      return inviteLink
        ? `Oi, ${name}! Passando para lembrar do convite do Nutrindo, onde vai ficar o seu plano. É só abrir este link: ${inviteLink}`
        : `Oi, ${name}! Aqui é ${nutritionistName}.`;
    default:
      return `Oi, ${name}! O convite do Nutrindo que enviei expirou. Vou mandar um novo link por aqui.`;
  }
}
