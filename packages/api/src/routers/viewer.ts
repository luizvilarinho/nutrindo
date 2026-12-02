import { crnSchema, phoneSchema, TERMS_VERSION } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { audit } from "../audit";
import { loadViewer } from "../load-viewer";
import { authedProcedure, createTRPCRouter } from "../trpc";

const { consents, nutritionists, profiles } = schema;

const onboardingInputSchema = z
  .object({
    area: z.enum(["nutritionist", "patient"]),
    fullName: z.string().trim().min(3, "Informe seu nome completo").max(120),
    termsVersion: z.string().refine((v) => v === TERMS_VERSION, "Os termos foram atualizados. Recarregue a página e aceite de novo."),
    phone: phoneSchema.optional(),
    crnRegion: crnSchema.shape.crnRegion.optional(),
    crnNumber: crnSchema.shape.crnNumber.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.area !== "nutritionist") return;
    if (!v.phone) ctx.addIssue({ code: "custom", path: ["phone"], message: "Informe o telefone" });
    if (v.crnRegion === undefined) ctx.addIssue({ code: "custom", path: ["crnRegion"], message: "Escolha a região do CRN" });
    if (v.crnNumber === undefined) ctx.addIssue({ code: "custom", path: ["crnNumber"], message: "Informe o número do CRN" });
  });

export const viewerRouter = createTRPCRouter({
  me: authedProcedure.query(({ ctx }) => ctx.viewer),

  /** Primeira entrada: perfil, aceite LGPD do cadastro e, se nutricionista, a linha com o CRN. Idempotente. */
  completeOnboarding: authedProcedure.input(onboardingInputSchema).mutation(async ({ ctx, input }) => {
    const userId = ctx.user.id;
    const phone = input.phone ?? null;

    await ctx.db.transaction(async (tx) => {
      await tx
        .insert(profiles)
        .values({ id: userId, fullName: input.fullName, phone, defaultArea: input.area, onboardedAt: new Date() })
        .onConflictDoNothing();

      const [lgpd] = await tx
        .select({ id: consents.id })
        .from(consents)
        .where(and(eq(consents.userId, userId), isNull(consents.patientId), eq(consents.kind, "lgpd"), isNull(consents.revokedAt)))
        .limit(1);
      if (!lgpd) {
        // Dois envios ao mesmo tempo: o índice único deixa entrar só um aceite (e um evento).
        const [created] = await tx
          .insert(consents)
          .values({ userId, patientId: null, kind: "lgpd", termsVersion: input.termsVersion })
          .onConflictDoNothing()
          .returning({ id: consents.id });
        if (created) await audit(tx, {
          actor: { userId, area: input.area },
          action: "consent.granted",
          resourceType: "consent",
          resourceId: created.id,
          metadata: { kind: "lgpd", termsVersion: input.termsVersion },
        });
      }

      if (input.area === "nutritionist") {
        await tx
          .insert(nutritionists)
          .values({ userId, crnRegion: input.crnRegion, crnNumber: input.crnNumber, contactPhone: phone })
          .onConflictDoNothing();
      }
    });

    return loadViewer(ctx.db, ctx.user);
  }),
});
