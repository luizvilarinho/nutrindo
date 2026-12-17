import { z } from "zod";
import { APP_TIME_ZONE, todayIn } from "./dates";
import type { Food } from "./domain";
import { normalize } from "./text";

/** Hoje em São Paulo, no momento da validação (datas "não podem estar no futuro"). */
const today = () => todayIn(APP_TIME_ZONE, new Date());

export const foodSearchInputSchema = z.object({
  query: z.string().trim().min(2).max(100),
  limit: z.number().int().min(1).max(50).default(20),
});
export type FoodSearchInput = z.infer<typeof foodSearchInputSchema>;

// Os schemas dos formulários recebem os valores como texto e devolvem valores tipados.
// Os mesmos schemas validam os inputs da API quando os dados são os mesmos.
// Mensagens em PT-BR, curtas, com exemplo quando ajuda.

/** Ponto só como separador de milhar: "1.000", "12.500.000" (sem zero à esquerda, para "0.500" seguir decimal). */
const THOUSANDS_ONLY = /^-?[1-9]\d{0,2}(\.\d{3})+$/;

/** Aceita "1,5", "1.5", "1.000" (mil) e "1.000,5". Vazio → null; texto não numérico → NaN. */
export function parseDecimal(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === "number") return value;
  const s = value.trim().replace(/\s/g, "");
  if (s === "") return null;
  const normalized = s.includes(",") || THOUSANDS_ONLY.test(s) ? s.replace(/\./g, "").replace(",", ".") : s;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

/** Primeiro erro de cada campo: { email: "Informe um e-mail válido..." }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

const MSG = {
  email: "Informe um e-mail válido, como nome@exemplo.com",
  phone: "Informe DDD e número, como (11) 98765-4321",
  crnRegion: "Escolha a região do CRN",
  crnNumber: "Informe só os números do CRN (de 3 a 6)",
  password: "A senha precisa ter pelo menos 8 caracteres",
};

/** Número decimal em texto, obrigatório, dentro de [min, max]. */
function decimalField(min: number, max: number, message: string, requiredMessage = message) {
  return z
    .string()
    .transform((v, ctx) => {
      const n = parseDecimal(v);
      if (n === null) {
        ctx.addIssue({ code: "custom", message: requiredMessage });
        return z.NEVER;
      }
      if (Number.isNaN(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return n;
    });
}

/** Número decimal em texto, opcional (vazio → null), não negativo. */
function optionalNonNegative(message = "Use um número igual ou maior que zero") {
  return z.string().transform((v, ctx) => {
    const n = parseDecimal(v);
    if (n === null) return null;
    if (Number.isNaN(n) || n < 0) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return n;
  });
}

export const emailSchema = z.string().trim().min(1, "Informe o e-mail").pipe(z.email(MSG.email));

/** E-mail opcional: vazio vira null. */
export const optionalEmailSchema = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.email(MSG.email).nullable());

/** Telefone opcional (10 ou 11 dígitos com DDD). Vazio vira null; guarda só os dígitos. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const digits = v.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 11) {
      ctx.addIssue({ code: "custom", message: MSG.phone });
      return z.NEVER;
    }
    return digits;
  });

/** Telefone obrigatório. */
export const requiredPhoneSchema = z
  .string()
  .trim()
  .min(1, "Informe o telefone")
  .pipe(phoneSchema)
  .transform((v) => v as string);

export const crnSchema = z.object({
  crnRegion: z.coerce.number({ error: MSG.crnRegion }).int().min(1, MSG.crnRegion).max(11, MSG.crnRegion),
  crnNumber: z.string().trim().regex(/^\d{3,6}$/, MSG.crnNumber),
});

export const passwordSchema = z.string().min(8, MSG.password);

/**
 * `when` da conferência "senha = confirmação": roda mesmo com outros campos inválidos (o zod pula o
 * `refine` do objeto nesse caso), para o erro aparecer junto com os demais.
 */
export function passwordsFilled(payload: { value: unknown }): boolean {
  const v = payload.value as { password?: unknown; confirmPassword?: unknown } | null;
  return typeof v?.password === "string" && typeof v.confirmPassword === "string";
}

/**
 * Código dos e-mails do Auth (cadastro e link de acesso). O tamanho segue o `otp_length` do projeto
 * Supabase, que vai de 6 a 10 e não é o mesmo no local e na nuvem. Guarda só os dígitos.
 */
export const otpCodeSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, ""))
  .pipe(z.string().regex(/^\d{6,10}$/, "Digite todos os números do código."));

export const signUpSchema = z
  .object({
    name: z.string().trim().min(3, "Informe seu nome completo"),
    email: emailSchema,
    phone: requiredPhoneSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, { error: "Para criar a conta, aceite os Termos do assinante e a Política de privacidade" }),
  })
  .extend(crnSchema.shape)
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    error: "As senhas não são iguais",
    when: passwordsFilled,
  });

export const nutritionistSchema = z
  .object({
    name: z.string().trim().min(3, "Informe seu nome completo"),
    email: emailSchema,
    phone: requiredPhoneSchema,
  })
  .extend(crnSchema.shape);

/** Data "AAAA-MM-DD" opcional que não pode estar no futuro. */
const pastDateOptional = (message: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || v <= today(), message);

export const patientSchema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome do paciente"),
    email: optionalEmailSchema,
    phone: phoneSchema,
    birthDate: pastDateOptional("A data de nascimento não pode estar no futuro"),
    sex: z.enum(["F", "M", ""]).transform((v) => (v === "" ? null : v)),
    objective: z.string().trim().max(120, "Use até 120 caracteres"),
    remoteCare: z.boolean(),
    inviteMode: z.enum(["email", "link", "nenhum"]),
  })
  .refine((v) => v.inviteMode !== "email" || v.email !== null, {
    path: ["email"],
    error: "Para enviar o convite por e-mail, informe o e-mail do paciente",
  });

export type PatientFormValues = z.input<typeof patientSchema>;
export type PatientInput = z.output<typeof patientSchema>;

/**
 * Dados do paciente já convertidos (saída do `patientSchema` sem o convite, ou linha do CSV).
 * É o que a API recebe no cadastro, na edição e na importação; o e-mail vai em minúsculas.
 */
export const patientDataSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do paciente").max(200, "Use até 200 caracteres"),
  email: z.string().trim().toLowerCase().pipe(z.email(MSG.email)).nullable(),
  phone: z.string().regex(/^\d{10,11}$/, MSG.phone).nullable(),
  birthDate: z.iso
    .date("Data de nascimento inválida")
    .refine((v) => v <= today(), "A data de nascimento não pode estar no futuro")
    .nullable(),
  sex: z.enum(["F", "M"]).nullable(),
  objective: z.string().trim().max(120, "Use até 120 caracteres"),
  remoteCare: z.boolean(),
});

export const assessmentSchema = z.object({
  date: z
    .string()
    .min(1, "Informe a data")
    .pipe(z.iso.date("Data inválida"))
    .refine((v) => v <= today(), "A data não pode estar no futuro"),
  weightKg: decimalField(2, 400, "Informe um peso entre 2 e 400 kg, como 72,4"),
  heightM: decimalField(0.4, 2.5, "Informe a altura em metros, entre 0,4 e 2,5, como 1,65"),
});

/** Valida uma quantidade numérica já convertida (construtor de plano). */
export function isValidGrams(n: number | null | undefined): boolean {
  return n != null && !Number.isNaN(n) && n >= 0.1 && n <= 5000 && Math.abs(Math.round(n * 10) - n * 10) < 1e-9;
}

export const foodSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do alimento"),
  group: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v)),
  referenceGrams: decimalField(0.1, 5000, "Informe a quantidade de referência em gramas, maior que zero"),
  kcal: optionalNonNegative(),
  proteinG: optionalNonNegative(),
  carbsG: optionalNonNegative(),
  fatG: optionalNonNegative(),
  fiberG: optionalNonNegative(),
});

export const measureSchema = z.object({
  label: z.string().trim().min(1, "Informe o nome da medida, como colher de sopa"),
  plural: z.string().trim(),
  grams: decimalField(0.1, 5000, "Informe quantos gramas tem a medida"),
});

/** Nome já usado por outra medida do alimento (sem acento e sem caixa). */
export function measureNameTaken(food: Food, label: string, exceptId?: string): boolean {
  const name = normalize(label);
  return food.measures.some((m) => m.id !== exceptId && normalize(m.label) === name);
}

export const MEASURE_NAME_TAKEN = "Já existe uma medida com este nome.";

export const settingsSchema = z.object({
  inactivityDays: z.coerce
    .number({ error: "Informe um número de dias entre 1 e 30" })
    .int("Informe um número inteiro de dias")
    .min(1, "Informe um número de dias entre 1 e 30")
    .max(30, "Informe um número de dias entre 1 e 30"),
  showNumbersByDefault: z.boolean(),
});
