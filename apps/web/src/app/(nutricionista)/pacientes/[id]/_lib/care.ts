// Textos das contratações, pagamentos e consultas usados na aba, no cabeçalho e nos diálogos.
import type { CarePackage, CarePackageState, CarePaymentMethod } from "@nutrindo/core";
import { fmtNumber, toISODate } from "@/lib/format";

export const METHOD_LABELS: Record<CarePaymentMethod, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  cartao: "Cartão",
  transferencia: "Transferência",
  outro: "Outro",
};

/** Selo da contratação no histórico; em andamento não tem selo. */
export const STATE_LABELS: Record<CarePackageState, string | null> = {
  andamento: null,
  concluida: "Concluída",
  encerrada: "Encerrada",
  anulada: "Anulada",
};

/** "Restam 2 de 4", "Resta 1 de 4"; sem total: "Resta 1 consulta", "Restam 5 consultas". */
export function remainingLabel(remaining: number, total: number | null): string {
  const verb = remaining === 1 ? "Resta" : "Restam";
  if (total) return `${verb} ${fmtNumber(remaining)} de ${fmtNumber(total)}`;
  return `${verb} ${fmtNumber(remaining)} ${remaining === 1 ? "consulta" : "consultas"}`;
}

/** Saldo de uma contratação; a avulsa não mostra "de 1". */
export function packageRemainingLabel(p: CarePackage): string {
  return remainingLabel(p.remaining, p.sessionCount > 1 ? p.sessionCount : null);
}

/** A data já passou (o próprio dia ainda vale). */
export function isPast(date: string | null): date is string {
  return date !== null && date < toISODate();
}

/** Valor recebido, já sem o que foi devolvido. */
export function receivedCents(p: CarePackage): number {
  return p.paidCents - p.refundedCents;
}

/** Quanto ainda pode ser recebido: na encerrada, o que ficou em aberto; na anulada, nada. */
export function owedCents(p: CarePackage): number {
  if (p.state === "anulada") return 0;
  return p.state === "encerrada" ? p.unreceivedCents : p.dueCents;
}
