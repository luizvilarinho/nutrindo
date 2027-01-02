// Contratações, pagamentos e consultas do paciente. O saldo é sempre calculado, nunca gravado,
// e só contam lançamentos não anulados (quem chama soma só esses).
import { fmtCents } from "./money";

export type CarePackageKind = "avulsa" | "pacote";
export type CarePaymentKind = "pagamento" | "devolucao";
export type CarePaymentMethod = "pix" | "dinheiro" | "cartao" | "transferencia" | "outro";
export const PAYMENT_METHOD_LABELS: Record<CarePaymentMethod, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  cartao: "Cartão",
  transferencia: "Transferência",
  outro: "Outro",
};

export type CareSessionResult = "realizada" | "falta";
export type CarePackageState = "andamento" | "concluida" | "encerrada" | "anulada";

/** O que fica gravado de uma contratação; o resto é calculado. */
export type CarePackageFields = {
  id: string;
  patientId: string;
  kind: CarePackageKind;
  description: string;
  sessionCount: number;
  /** Consultas feitas antes do cadastro (pacote que começou antes de usar o Nutrindo). */
  usedBefore: number;
  priceCents: number;
  contractedOn: string;
  paymentDueOn: string | null;
  validUntil: string | null;
  createdAt: string;
  /** Última alteração dos dados da contratação: a edição confere se a tela não estava desatualizada. */
  updatedAt: string;
  closedAt: string | null;
  voidedAt: string | null;
};

/** Somas dos lançamentos não anulados de uma contratação. */
export type CareTotals = { paidCents: number; refundedCents: number; usedSessions: number };

export type CarePackage = CarePackageFields &
  CareTotals & {
    remaining: number;
    dueCents: number;
    /** Valor que ficou sem receber numa contratação encerrada. */
    unreceivedCents: number;
    state: CarePackageState;
  };

/** Selos do cabeçalho e da lista. `total`: só quando uma única contratação de várias consultas tem saldo. */
export type CareSummary = { remaining: number; total: number | null; dueCents: number };

type CareEntryBase = { id: string; date: string; createdAt: string; voidedAt: string | null };

/** Linha do histórico do paciente. */
export type CareEntry = CareEntryBase &
  (
    | { type: "contratacao"; packageId: string }
    | { type: "pagamento"; packageId: string; kind: CarePaymentKind; amountCents: number; method: CarePaymentMethod; note: string }
    | { type: "consulta"; packageId: string | null; result: CareSessionResult }
  );

export function buildCarePackage(fields: CarePackageFields, totals: CareTotals): CarePackage {
  const remaining = fields.sessionCount - fields.usedBefore - totals.usedSessions;
  const dueCents = fields.priceCents - totals.paidCents + totals.refundedCents;
  const state = fields.voidedAt ? "anulada" : fields.closedAt ? "encerrada" : remaining === 0 && dueCents === 0 ? "concluida" : "andamento";
  return {
    ...fields,
    ...totals,
    remaining,
    dueCents,
    unreceivedCents: state === "encerrada" ? Math.max(0, fields.priceCents - totals.paidCents) : 0,
    state,
  };
}

/** Aberta: nem encerrada nem anulada (só estas entram no saldo e no valor a receber). */
export function isOpenPackage(p: Pick<CarePackage, "closedAt" | "voidedAt">): boolean {
  return !p.closedAt && !p.voidedAt;
}

/** Contratações abertas com saldo, na ordem de uso: a mais antiga primeiro (no empate, a cadastrada antes). */
export function packagesWithBalance(packages: CarePackage[]): CarePackage[] {
  return packages
    .filter((p) => isOpenPackage(p) && p.remaining > 0)
    .sort((a, b) => a.contractedOn.localeCompare(b.contractedOn) || a.createdAt.localeCompare(b.createdAt));
}

/** Contratação sugerida para a próxima consulta. */
export function nextPackage(packages: CarePackage[]): CarePackage | null {
  return packagesWithBalance(packages)[0] ?? null;
}

export function careSummary(packages: CarePackage[]): CareSummary {
  const withBalance = packagesWithBalance(packages);
  const only = withBalance.length === 1 ? withBalance[0]! : null;
  return {
    remaining: withBalance.reduce((sum, p) => sum + p.remaining, 0),
    total: only && only.sessionCount > 1 ? only.sessionCount : null,
    dueCents: packages.filter(isOpenPackage).reduce((sum, p) => sum + p.dueCents, 0),
  };
}

/**
 * O que impede a edição de uma contratação com lançamentos, por campo: o valor não fica abaixo do que já foi
 * recebido nem a quantidade abaixo das consultas usadas. Vazio quando pode salvar.
 */
export function packageEditErrors(
  pkg: CareTotals,
  data: Pick<CarePackageFields, "priceCents" | "sessionCount" | "usedBefore">,
): Partial<Record<"priceCents" | "sessionCount", string>> {
  const received = pkg.paidCents - pkg.refundedCents;
  const used = data.usedBefore + pkg.usedSessions;
  const before = data.usedBefore > 0 ? ` e ${data.usedBefore} de antes do Nutrindo` : "";
  return {
    ...(data.priceCents < received && {
      priceCents: `O valor não pode ser menor que o já recebido: ${fmtCents(received)}. Se o pagamento também está errado, anule-o antes no histórico.`,
    }),
    ...(data.sessionCount < used && {
      sessionCount: `A quantidade não pode ser menor que ${used}: ${pkg.usedSessions === 1 ? "1 consulta registrada" : `${pkg.usedSessions} consultas registradas`} aqui${before}. Se uma registrada está errada, anule-a antes no histórico.`,
    }),
  };
}

/** Texto usado quando o nutricionista não escreve a descrição. */
export function defaultDescription(kind: CarePackageKind, count: number): string {
  return kind === "avulsa" ? "Consulta avulsa" : `Pacote de ${count} consultas`;
}

/** Histórico do mais recente para o mais antigo. */
export function sortCareHistory(entries: CareEntry[]): CareEntry[] {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
