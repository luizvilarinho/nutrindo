import { initTRPC, TRPCError } from "@trpc/server";
import type { Database } from "@nutrindo/db";
import superjson from "superjson";
import { ZodError } from "zod";

/**
 * Contexto de cada requisição. Quem chama (web, mobile, testes) monta o contexto;
 * a API não depende de Next.js nem de cookies.
 */
export type TRPCContext = {
  db: Database;
  /** id do usuário autenticado no Supabase, ou null se anônimo. */
  userId: string | null;
};

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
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

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.userId) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({ ctx: { ...ctx, userId: ctx.userId } });
});
