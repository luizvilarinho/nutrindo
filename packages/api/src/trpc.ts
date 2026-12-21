import { initTRPC, TRPCError } from "@trpc/server";
import { canEnterPatientArea } from "@nutrindo/core";
import type { Database } from "@nutrindo/db";
import superjson from "superjson";
import { ZodError } from "zod";
import type { BillingGateway } from "./billing/gateway";
import type { ConversionTracker } from "./conversion";
import type { EmailSender } from "./email";
import { loadViewer } from "./load-viewer";

/** Usuário autenticado no Supabase, como a API precisa dele. */
export type AuthUser = {
  id: string;
  email: string;
  /** Quando esta sessão entrou (senha, link, código ou Google); não muda ao renovar o token. */
  sessionSignedInAt: Date | null;
  hasPassword: boolean;
};

/**
 * Contexto de cada requisição. Quem chama (web, mobile, testes) monta o contexto;
 * a API não depende de Next.js nem de cookies.
 */
export type TRPCContext = {
  db: Database;
  /** Usuário autenticado, ou null se anônimo. */
  user: AuthUser | null;
  /** Origem do app, para montar links de e-mail. */
  appUrl: string;
  /** Envio de e-mail do app; null quando não há SMTP configurado. */
  email: EmailSender | null;
  /** Mercado Pago; null quando não há `MP_ACCESS_TOKEN`. */
  billing: BillingGateway | null;
  /**
   * `MP_TEST_PAYER_EMAIL`: e-mail de usuário de teste que substitui o da sessão como pagador em toda chamada
   * ao Mercado Pago. Só com as credenciais de teste; vazio (null) com as reais.
   */
  testPayerEmail?: string | null;
  /** Eventos de conversão (Vercel Web Analytics no web); null ou ausente: não envia. */
  conversions?: ConversionTracker | null;
};

export const INTERNAL_MESSAGE = "Algo deu errado. Tente de novo.";

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      // Erro inesperado (do banco, por exemplo) pode trazer SQL e valores: o cliente recebe só um texto
      // genérico, e quem monta o handler registra o erro no servidor.
      message: error.code === "INTERNAL_SERVER_ERROR" ? INTERNAL_MESSAGE : shape.message,
      data: {
        ...shape.data,
        zodError: error.cause instanceof ZodError ? error.cause.issues : null,
      },
    };
  },
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;

export const publicProcedure = t.procedure;

/** Sessão válida. Carrega o viewer (perfil, nutricionista e vínculos de paciente). */
export const authedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  const viewer = await loadViewer(ctx.db, ctx.user);
  return next({ ctx: { ...ctx, user: ctx.user, viewer } });
});

/** Exige a área de nutricionista. `ctx.nutritionistId` é o próprio usuário. */
export const nutritionistProcedure = authedProcedure.use(({ ctx, next }) => {
  if (!ctx.viewer.nutritionist) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Esta área é para nutricionistas." });
  }
  return next({ ctx: { ...ctx, nutritionistId: ctx.user.id } });
});

/**
 * Exige um vínculo de paciente utilizável (ativo, aceito e com os consentimentos).
 * Usa o vínculo aceito mais recente; o paciente nunca informa o `patientId`.
 */
export const patientProcedure = authedProcedure.use(({ ctx, next }) => {
  const link = ctx.viewer.patientLinks.find(canEnterPatientArea);
  if (!link) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Seu acesso à área do paciente não está liberado." });
  }
  return next({ ctx: { ...ctx, patientId: link.patientId } });
});
