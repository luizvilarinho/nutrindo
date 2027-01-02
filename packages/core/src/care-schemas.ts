// Validação de contratações, pagamentos e consultas: o mesmo schema na API e no formulário.
// O formulário converte o texto antes (`parseCents`, número); `null` e `NaN` caem na mensagem do campo.
import { z } from "zod";
import { APP_TIME_ZONE, todayIn, toMonthIn } from "./dates";
import { fmtCents, MAX_CENTS } from "./money";

const PRICE = "Informe o valor, como 300,00";
const PRICE_MAX = `O valor pode ir até ${fmtCents(MAX_CENTS)}`;
const COUNT = "Informe de 2 a 100 consultas";
const USED = "Não pode passar do total de consultas";
const USED_INVALID = "Informe um número, como 0 ou 2";
const DATE = "Informe uma data válida";
const MONTH = "Informe um mês válido";

const MIN_DATE = "2000-01-01";
/** Mês mais antigo que pode ter lançamento. */
export const MIN_MONTH = MIN_DATE.slice(0, 7);

const dateSchema = z.iso.date(DATE).refine((v) => v >= MIN_DATE, DATE);

/** Data de um lançamento: de 2000 até hoje em São Paulo. */
const pastDateSchema = dateSchema.refine((v) => v <= todayIn(APP_TIME_ZONE, new Date()), "A data não pode estar no futuro");

/** Mês "AAAA-MM" de 2000 até o atual em São Paulo. */
export const pastMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, MONTH)
  .refine((v) => v >= MIN_MONTH && v <= toMonthIn(new Date(), APP_TIME_ZONE), MONTH);

const centsSchema = (min: number) => z.number(PRICE).int(PRICE).min(min, PRICE).max(MAX_CENTS, PRICE_MAX);

export const carePackageSchema = z
  .object({
    kind: z.enum(["avulsa", "pacote"]),
    /** Vazia: a API grava o texto padrão. */
    description: z.string().trim().max(60, "Use até 60 caracteres"),
    sessionCount: z.number(COUNT).int(COUNT).min(1, COUNT).max(100, COUNT),
    usedBefore: z.number(USED_INVALID).int(USED_INVALID).min(0, USED_INVALID),
    priceCents: centsSchema(0),
    contractedOn: pastDateSchema,
    paymentDueOn: dateSchema.nullable(),
    validUntil: dateSchema.nullable(),
  })
  .superRefine(
    (v, ctx) => {
      const add = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
      if (v.kind === "pacote" ? v.sessionCount === 1 : v.sessionCount !== 1) add("sessionCount", v.kind === "pacote" ? COUNT : "Consulta avulsa tem 1 consulta");
      if (v.usedBefore > (v.kind === "avulsa" ? 0 : v.sessionCount)) add("usedBefore", USED);
      if (v.validUntil && v.validUntil < v.contractedOn) add("validUntil", "A validade não pode ser antes da contratação");
    },
    // Roda mesmo com outro campo inválido, para mostrar todos os erros de uma vez.
    { when: ({ value }) => typeof value === "object" && value !== null },
  );
export type CarePackageInput = z.output<typeof carePackageSchema>;

export const carePaymentSchema = z.object({
  kind: z.enum(["pagamento", "devolucao"]),
  amountCents: centsSchema(1),
  paidOn: pastDateSchema,
  method: z.enum(["pix", "dinheiro", "cartao", "transferencia", "outro"]),
  note: z.string().trim().max(200, "Use até 200 caracteres"),
});
export type CarePaymentInput = z.output<typeof carePaymentSchema>;

/** Valor de uma cobrança (o teto é o que falta receber, conferido na API). */
export const chargeAmountSchema = centsSchema(1);

export const careSessionSchema = z.object({
  date: pastDateSchema,
  result: z.enum(["realizada", "falta"]),
});
export type CareSessionInput = z.output<typeof careSessionSchema>;
