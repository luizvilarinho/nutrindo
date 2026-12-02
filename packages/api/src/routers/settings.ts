import { nutritionistSchema, settingsSchema, type Nutritionist, type Settings } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { DbExecutor } from "../db";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

// Configurações do nutricionista: perfil profissional e preferências de acompanhamento.
// O e-mail é o da conta (só leitura): trocar o e-mail de acesso é outro fluxo.

const { nutritionists, profiles } = schema;

async function loadSettings(db: DbExecutor, userId: string): Promise<Settings> {
  const [row] = await db
    .select({ inactivityDays: nutritionists.inactivityDays, showNumbersByDefault: nutritionists.showNumbersByDefault })
    .from(nutritionists)
    .where(eq(nutritionists.userId, userId))
    .limit(1);
  return row!;
}

export const settingsRouter = createTRPCRouter({
  /** Perfil, preferências e se a conta tem senha (a exportação pede a senha ou uma entrada nova). */
  get: nutritionistProcedure.query(async ({ ctx }): Promise<{ nutritionist: Nutritionist; settings: Settings; hasPassword: boolean }> => ({
    nutritionist: ctx.viewer.nutritionist!,
    settings: await loadSettings(ctx.db, ctx.nutritionistId),
    hasPassword: ctx.user.hasPassword,
  })),

  update: nutritionistProcedure
    .input(
      z.object({
        nutritionist: nutritionistSchema.omit({ email: true }).extend({ name: z.string().trim().min(3, "Informe seu nome completo").max(120) }).optional(),
        settings: settingsSchema.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        if (input.nutritionist) {
          const { name, phone, crnRegion, crnNumber } = input.nutritionist;
          await tx.update(profiles).set({ fullName: name }).where(eq(profiles.id, ctx.nutritionistId));
          await tx.update(nutritionists).set({ contactPhone: phone, crnRegion, crnNumber }).where(eq(nutritionists.userId, ctx.nutritionistId));
        }
        if (input.settings) {
          await tx.update(nutritionists).set(input.settings).where(eq(nutritionists.userId, ctx.nutritionistId));
        }
      });
      return { ok: true as const };
    }),
});
