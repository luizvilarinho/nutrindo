import { pixSettingsSchema } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, count, eq, exists, isNull } from "drizzle-orm";
import { audit } from "../audit";
import type { DbExecutor } from "../db";
import type { EmailSender } from "../email";
import { PIX_KEY_TYPE_TO_DB, toDomainPixSettings } from "../mappers/care";
import { assertRecentSignIn, isRecentSignIn } from "../recent-sign-in";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";
import { escapeHtml } from "./invites";

// Dados para receber do nutricionista (chave Pix). A chave decide para onde vai o dinheiro das cobranças:
// mudar exige entrada recente, invalida os links já enviados e avisa por e-mail.

const { careCharges, carePackages, patients, pixSettings } = schema;

export const PIX_EMAIL_SUBJECT = "Seus dados do Pix no Nutrindo mudaram";

const SIGN_IN_MESSAGE = "Para mudar os dados para receber, entre de novo.";

/** Trava os dados para receber. Sempre antes de pacientes e contratações (mesma ordem de `care.createCharge`). */
async function lockPixSettings(tx: DbExecutor, nutritionistId: string) {
  const [row] = await tx.select().from(pixSettings).where(eq(pixSettings.nutritionistId, nutritionistId)).for("update");
  return row ?? null;
}

/** Invalida todos os links de cobrança abertos do nutricionista e devolve quantos eram. */
async function revokeAllCharges(tx: DbExecutor, nutritionistId: string): Promise<number> {
  const rows = await tx
    .update(careCharges)
    .set({ revokedAt: new Date() })
    .where(
      and(
        isNull(careCharges.revokedAt),
        exists(
          tx
            .select({ id: carePackages.id })
            .from(carePackages)
            .innerJoin(patients, eq(patients.id, carePackages.patientId))
            .where(and(eq(carePackages.id, careCharges.packageId), eq(patients.nutritionistId, nutritionistId))),
        ),
      ),
    )
    .returning({ id: careCharges.id });
  return rows.length;
}

/** Avisa a própria pessoa que a chave mudou. A chave não vai no e-mail, e a falha no envio não desfaz a mudança. */
async function sendPixEmail(sender: EmailSender | null, to: string, appUrl: string, change: "cadastrada" | "trocada" | "removida"): Promise<boolean> {
  if (!sender) return false;
  const intro = `Olá! A chave Pix que recebe os pagamentos dos seus pacientes foi ${change} no Nutrindo.`;
  const advice = `Se foi você, não precisa fazer nada. Se não foi, troque sua senha em ${appUrl}/recuperar-acesso e confira a chave em ${appUrl}/configuracoes.`;
  try {
    await sender.send({
      to,
      subject: PIX_EMAIL_SUBJECT,
      text: `${intro}\n\n${advice}`,
      html: `<p>${escapeHtml(intro)}</p>\n<p>${escapeHtml(advice)}</p>`,
    });
    return true;
  } catch {
    console.error("Falha ao enviar o aviso de mudança da chave Pix.");
    return false;
  }
}

export const pixRouter = createTRPCRouter({
  /** Dados para receber, quantas cobranças abertas uma troca de chave invalidaria e se a entrada é recente. */
  get: nutritionistProcedure.query(async ({ ctx }) => {
    const [[row], [charges]] = await Promise.all([
      ctx.db.select().from(pixSettings).where(eq(pixSettings.nutritionistId, ctx.nutritionistId)).limit(1),
      ctx.db
        .select({ open: count() })
        .from(careCharges)
        .innerJoin(carePackages, eq(carePackages.id, careCharges.packageId))
        .innerJoin(patients, eq(patients.id, carePackages.patientId))
        .where(
          and(
            eq(patients.nutritionistId, ctx.nutritionistId),
            isNull(careCharges.revokedAt),
            isNull(carePackages.closedAt),
            isNull(carePackages.voidedAt),
          ),
        ),
    ]);
    return { pix: row ? toDomainPixSettings(row) : null, openCharges: charges?.open ?? 0, recentSignIn: isRecentSignIn(ctx.user) };
  }),

  save: nutritionistProcedure.input(pixSettingsSchema).mutation(async ({ ctx, input }) => {
    assertRecentSignIn(ctx.user, SIGN_IN_MESSAGE);
    const { previous, keyChanged, revokedCharges } = await ctx.db.transaction(async (tx) => {
      const previous = await lockPixSettings(tx, ctx.nutritionistId);
      const values = { ...input, keyType: PIX_KEY_TYPE_TO_DB[input.keyType] };
      const keyChanged = previous?.key !== values.key || previous.keyType !== values.keyType;
      await tx
        .insert(pixSettings)
        .values({ nutritionistId: ctx.nutritionistId, ...values })
        .onConflictDoUpdate({ target: pixSettings.nutritionistId, set: values });
      const revokedCharges = keyChanged ? await revokeAllCharges(tx, ctx.nutritionistId) : 0;
      await audit(tx, {
        actor: { userId: ctx.nutritionistId, area: "nutritionist" },
        action: "pix.saved",
        resourceType: "pix_settings",
        resourceId: ctx.nutritionistId,
        metadata: { keyType: values.keyType, keyChanged, revokedCharges },
      });
      return { previous, keyChanged, revokedCharges };
    });
    const emailSent = keyChanged ? await sendPixEmail(ctx.email, ctx.user.email, ctx.appUrl, previous ? "trocada" : "cadastrada") : false;
    return { revokedCharges, emailSent };
  }),

  remove: nutritionistProcedure.mutation(async ({ ctx }) => {
    assertRecentSignIn(ctx.user, SIGN_IN_MESSAGE);
    const revokedCharges = await ctx.db.transaction(async (tx) => {
      if (!(await lockPixSettings(tx, ctx.nutritionistId))) return null;
      await tx.delete(pixSettings).where(eq(pixSettings.nutritionistId, ctx.nutritionistId));
      const revokedCharges = await revokeAllCharges(tx, ctx.nutritionistId);
      await audit(tx, {
        actor: { userId: ctx.nutritionistId, area: "nutritionist" },
        action: "pix.removed",
        resourceType: "pix_settings",
        resourceId: ctx.nutritionistId,
        metadata: { revokedCharges },
      });
      return revokedCharges;
    });
    if (revokedCharges === null) return { revokedCharges: 0, emailSent: false };
    return { revokedCharges, emailSent: await sendPixEmail(ctx.email, ctx.user.email, ctx.appUrl, "removida") };
  }),
});
