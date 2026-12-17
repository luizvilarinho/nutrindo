import { z } from "zod";
import { fieldErrors, passwordSchema, passwordsFilled } from "@nutrindo/core";

/** Senha nova com confirmação. */
export const newPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], error: "As senhas não são iguais", when: passwordsFilled });

/** Erros de envio de e-mail do Auth com mensagem própria; os demais ficam com a genérica (`fallback`). */
export function sendErrorMessage(code: string | undefined, fallback: string): string {
  if (code === "over_email_send_rate_limit") return "Muitos envios agora. Tente de novo em alguns minutos.";
  if (code === "email_address_not_authorized") return "O envio de e-mails está indisponível no momento. Tente de novo mais tarde.";
  return fallback;
}

/** Link de texto com área de toque de 48px no celular. */
export const TEXT_LINK =
  "inline-flex min-h-12 items-center self-start type-body-sm font-medium text-primary underline-offset-4 hover:underline sm:min-h-10";

/** Repassa o `next` (ex.: o convite) nos links entre Entrar e Criar conta, para não perder o destino no caminho. */
export function withNext(href: string, next: string | null): string {
  if (!next) return href;
  return `${href}${href.includes("?") ? "&" : "?"}next=${encodeURIComponent(next)}`;
}

/** Erros por campo de um schema zod, ou `{}` quando os valores são válidos. */
export function validate<T extends z.ZodType>(schema: T, values: unknown): Record<string, string> {
  const result = schema.safeParse(values);
  return result.success ? {} : fieldErrors(result.error);
}

/** Leva o foco ao primeiro campo com erro, na ordem do formulário. O id do campo é `${prefix}-${nome}`. */
export function focusFirstError(errors: Record<string, string>, order: string[], prefix: string): void {
  const key = order.find((k) => errors[k]);
  if (key) document.getElementById(`${prefix}-${key}`)?.focus();
}
