import {
  buildCarePackage,
  type CareEntry,
  type CarePackage,
  type CarePackageInput,
  type CarePackageKind,
  type CarePaymentKind,
  type CarePaymentMethod,
  type CareSessionResult,
  type CareTotals,
  type MonthPayment,
  type MonthSession,
  type PixKeyType,
  type PixSettings,
} from "@nutrindo/core";
import type { CarePackageRow, CarePaymentRow, CareSessionRow, NewCarePackageRow, PixSettingsRow } from "@nutrindo/db";

export const PACKAGE_KIND_TO_DB = { avulsa: "single", pacote: "package" } as const satisfies Record<CarePackageKind, CarePackageRow["kind"]>;
export const PAYMENT_KIND_TO_DB = { pagamento: "payment", devolucao: "refund" } as const satisfies Record<CarePaymentKind, CarePaymentRow["kind"]>;
export const PAYMENT_METHOD_TO_DB = {
  pix: "pix",
  dinheiro: "cash",
  cartao: "card",
  transferencia: "transfer",
  outro: "other",
} as const satisfies Record<CarePaymentMethod, CarePaymentRow["method"]>;
export const SESSION_RESULT_TO_DB = { realizada: "done", falta: "missed" } as const satisfies Record<CareSessionResult, CareSessionRow["outcome"]>;
export const PIX_KEY_TYPE_TO_DB = {
  aleatoria: "random",
  cpf: "cpf",
  cnpj: "cnpj",
  telefone: "phone",
  email: "email",
} as const satisfies Record<PixKeyType, PixSettingsRow["keyType"]>;

const PACKAGE_KIND: Record<CarePackageRow["kind"], CarePackageKind> = { single: "avulsa", package: "pacote" };
const PAYMENT_KIND: Record<CarePaymentRow["kind"], CarePaymentKind> = { payment: "pagamento", refund: "devolucao" };
const PAYMENT_METHOD: Record<CarePaymentRow["method"], CarePaymentMethod> = {
  pix: "pix",
  cash: "dinheiro",
  card: "cartao",
  transfer: "transferencia",
  other: "outro",
};
const SESSION_RESULT: Record<CareSessionRow["outcome"], CareSessionResult> = { done: "realizada", missed: "falta" };
const PIX_KEY_TYPE: Record<PixSettingsRow["keyType"], PixKeyType> = { random: "aleatoria", cpf: "cpf", cnpj: "cnpj", phone: "telefone", email: "email" };

export function toDomainCarePackage(row: CarePackageRow, totals: CareTotals): CarePackage {
  return buildCarePackage(
    {
      id: row.id,
      patientId: row.patientId,
      kind: PACKAGE_KIND[row.kind],
      description: row.description,
      sessionCount: row.sessionCount,
      usedBefore: row.usedBefore,
      priceCents: row.priceCents,
      contractedOn: row.contractedOn,
      paymentDueOn: row.paymentDueOn,
      validUntil: row.validUntil,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
      voidedAt: row.voidedAt?.toISOString() ?? null,
    },
    totals,
  );
}

/** Colunas de uma contratação nova. A descrição já vem preenchida (texto padrão incluído). */
export function toCarePackageValues(data: CarePackageInput): Omit<NewCarePackageRow, "id" | "patientId"> {
  return { ...data, kind: PACKAGE_KIND_TO_DB[data.kind] };
}

export function toPaymentEntry(row: CarePaymentRow): Extract<CareEntry, { type: "pagamento" }> {
  return {
    type: "pagamento",
    id: row.id,
    date: row.paidOn,
    createdAt: row.createdAt.toISOString(),
    voidedAt: row.voidedAt?.toISOString() ?? null,
    packageId: row.packageId,
    kind: PAYMENT_KIND[row.kind],
    amountCents: row.amountCents,
    method: PAYMENT_METHOD[row.method],
    note: row.note,
  };
}

export function toSessionEntry(row: CareSessionRow): Extract<CareEntry, { type: "consulta" }> {
  return {
    type: "consulta",
    id: row.id,
    date: row.occurredOn,
    createdAt: row.createdAt.toISOString(),
    voidedAt: row.voidedAt?.toISOString() ?? null,
    packageId: row.packageId,
    result: SESSION_RESULT[row.outcome],
  };
}

/** Linha da lista de recebimentos do mês. */
export function toMonthPayment(
  row: Pick<CarePaymentRow, "id" | "paidOn" | "kind" | "method" | "amountCents"> & { patientId: string; patientName: string },
): MonthPayment {
  return {
    id: row.id,
    date: row.paidOn,
    patientId: row.patientId,
    patientName: row.patientName,
    kind: PAYMENT_KIND[row.kind],
    method: PAYMENT_METHOD[row.method],
    amountCents: row.amountCents,
  };
}

export function toMonthSession(row: Pick<CareSessionRow, "occurredOn" | "patientId" | "outcome">): MonthSession {
  return { date: row.occurredOn, patientId: row.patientId, result: SESSION_RESULT[row.outcome] };
}

export function toDomainPixSettings(row: PixSettingsRow): PixSettings {
  return { keyType: PIX_KEY_TYPE[row.keyType], key: row.key, holderName: row.holderName, city: row.city };
}
