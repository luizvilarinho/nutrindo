import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { maskEmail, TERMS_VERSION, type InvitePreview, type InviteResult } from "@nutrindo/core";
import { schema, type InviteRow, type PatientRow } from "@nutrindo/db";
import { and, count, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { authUsers } from "drizzle-orm/supabase";
import { z } from "zod";
import { audit } from "../audit";
import type { DbExecutor } from "../db";
import type { EmailSender } from "../email";
import { toDomainNutritionist } from "../mappers/nutritionist";
import { toDomainInviteStatus } from "../mappers/invite";
import { assertOwnPatient } from "../ownership";
import { authedProcedure, createTRPCRouter, nutritionistProcedure, publicProcedure } from "../trpc";

const { auditEvents, consents, invites, nutritionists, patients, profiles } = schema;

/** Validade do convite. */
export const INVITE_TTL_DAYS = 30;
/**
 * Validade do convite de paciente sem e-mail: qualquer conta com o link aceita (não há e-mail para
 * conferir), então o link encaminhado vale por menos tempo.
 */
export const OPEN_INVITE_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Convites por e-mail de cada nutricionista (o envio usa o e-mail do app; evita uso para spam). */
export const EMAIL_INVITES_PER_HOUR = 20;
export const EMAIL_INVITES_PER_DAY = 100;
const EMAIL_LIMIT_MESSAGE = "Você chegou ao limite de convites por e-mail por agora. Tente mais tarde ou envie o convite pelo link.";

/** Assunto fixo: o nome digitado pela nutricionista não vai no assunto. */
export const INVITE_EMAIL_SUBJECT = "Seu convite para o Nutrindo";

const channelSchema = z.enum(["email", "link"]);

/** "Marina Costa" → "Marina". */
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function badRequest(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}

/** Recusa o convite por e-mail acima do limite da última hora ou do último dia (conta pela auditoria). */
async function assertEmailQuota(tx: DbExecutor, nutritionistId: string, now: Date): Promise<void> {
  const hourAgo = new Date(now.getTime() - HOUR_MS).toISOString();
  const [row] = await tx
    .select({
      day: count(),
      hour: sql<number>`count(*) filter (where ${auditEvents.createdAt} > ${hourAgo}::timestamptz)`.mapWith(Number),
    })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.actorUserId, nutritionistId),
        eq(auditEvents.action, "invite.created"),
        sql`${auditEvents.metadata}->>'channel' = 'email'`,
        gt(auditEvents.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  if ((row?.hour ?? 0) >= EMAIL_INVITES_PER_HOUR || (row?.day ?? 0) >= EMAIL_INVITES_PER_DAY) badRequest(EMAIL_LIMIT_MESSAGE);
}

/**
 * Gera um convite novo para o paciente (revoga o pendente anterior) e audita. Rode dentro da
 * transação de quem chama; o envio do e-mail fica para depois do commit (`sendInviteEmail`).
 */
export async function issueInvite(
  tx: DbExecutor,
  input: { nutritionistId: string; patient: PatientRow; channel: "email" | "link"; now: Date },
): Promise<InviteRow> {
  const { nutritionistId, patient, channel, now } = input;
  if (!patient.active) badRequest("Reative o paciente para enviar o convite.");
  if (patient.userId) badRequest("Este paciente já tem acesso ativo.");
  if (channel === "email" && !patient.email) badRequest("Para enviar o convite por e-mail, informe o e-mail do paciente.");
  if (channel === "email") await assertEmailQuota(tx, nutritionistId, now);

  await tx
    .update(invites)
    .set({ status: "revoked", revokedAt: now })
    .where(and(eq(invites.patientId, patient.id), eq(invites.status, "pending")));
  const [row] = await tx
    .insert(invites)
    .values({
      patientId: patient.id,
      nutritionistId,
      token: randomBytes(32).toString("base64url"),
      channel,
      status: "pending",
      expiresAt: new Date(now.getTime() + (patient.email ? INVITE_TTL_DAYS : OPEN_INVITE_TTL_DAYS) * DAY_MS),
      sentAt: now,
      createdAt: now,
    })
    .returning();
  await audit(tx, {
    actor: { userId: nutritionistId, area: "nutritionist" },
    action: "invite.created",
    resourceType: "invite",
    resourceId: row!.id,
    patientId: patient.id,
    metadata: { channel },
  });
  return row!;
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function inviteUrl(appUrl: string, token: string): string {
  return `${appUrl}/convite/${token}`;
}

/** Envia o convite por e-mail. Devolve se foi; falha no envio não desfaz o convite. */
export async function sendInviteEmail(
  sender: EmailSender | null,
  msg: { to: string; patientName: string; nutritionistName: string; url: string },
): Promise<boolean> {
  if (!sender) return false;
  const greeting = `Olá, ${firstName(msg.patientName)}!`;
  const intro = `${msg.nutritionistName} convidou você para acompanhar seu plano alimentar no Nutrindo.`;
  const validity = `O convite vale por ${INVITE_TTL_DAYS} dias. Se você não esperava este e-mail, pode ignorá-lo.`;
  try {
    await sender.send({
      to: msg.to,
      subject: INVITE_EMAIL_SUBJECT,
      text: `${greeting}\n\n${intro}\n\nPara aceitar, abra o link:\n${msg.url}\n\n${validity}`,
      html: [
        `<p>${escapeHtml(greeting)}</p>`,
        `<p>${escapeHtml(intro)}</p>`,
        `<p><a href="${escapeHtml(msg.url)}">Aceitar o convite</a></p>`,
        `<p>Ou copie o link: ${escapeHtml(msg.url)}</p>`,
        `<p>${escapeHtml(validity)}</p>`,
      ].join("\n"),
    });
    return true;
  } catch {
    console.error("Falha ao enviar o convite por e-mail.");
    return false;
  }
}

export function toInviteResult(row: InviteRow, appUrl: string, emailSent: boolean): InviteResult {
  return {
    token: row.token,
    url: inviteUrl(appUrl, row.token),
    status: "pendente",
    expiresAt: row.expiresAt.toISOString(),
    emailSent,
  };
}

const EMPTY_PREVIEW: InvitePreview = {
  state: "invalido",
  patientFirstName: "",
  nutritionist: { name: "", email: "", phone: "", crnRegion: 0, crnNumber: "" },
  maskedEmail: null,
  remoteCare: false,
  emailRequired: false,
  wrongAccount: false,
};

export const invitesRouter = createTRPCRouter({
  /** Convite novo (revoga o pendente). Canal e-mail: envia se houver SMTP. */
  create: nutritionistProcedure.input(z.object({ patientId: z.uuid(), channel: channelSchema })).mutation(async ({ ctx, input }) => {
    const now = new Date();
    const { invite, patient } = await ctx.db.transaction(async (tx) => {
      const patient = await assertOwnPatient(tx, ctx.nutritionistId, input.patientId);
      const invite = await issueInvite(tx, { nutritionistId: ctx.nutritionistId, patient, channel: input.channel, now });
      return { invite, patient };
    });
    const url = inviteUrl(ctx.appUrl, invite.token);
    const emailSent =
      input.channel === "email" && patient.email
        ? await sendInviteEmail(ctx.email, { to: patient.email, patientName: patient.name, nutritionistName: ctx.viewer.nutritionist!.name, url })
        : false;
    return toInviteResult(invite, ctx.appUrl, emailSent);
  }),

  revoke: nutritionistProcedure.input(z.object({ patientId: z.uuid() })).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      await assertOwnPatient(tx, ctx.nutritionistId, input.patientId);
      const revoked = await tx
        .update(invites)
        .set({ status: "revoked", revokedAt: new Date() })
        .where(and(eq(invites.patientId, input.patientId), eq(invites.status, "pending")))
        .returning({ id: invites.id });
      for (const r of revoked) {
        await audit(tx, {
          actor: { userId: ctx.nutritionistId, area: "nutritionist" },
          action: "invite.revoked",
          resourceType: "invite",
          resourceId: r.id,
          patientId: input.patientId,
        });
      }
    });
    return { ok: true as const };
  }),

  /** Convites pendentes e válidos dos pacientes pedidos, na ordem pedida (fila de convites). */
  queue: nutritionistProcedure.input(z.object({ patientIds: z.array(z.uuid()).min(1).max(500) })).query(async ({ ctx, input }) => {
    const ids = [...new Set(input.patientIds)];
    const owned = await ctx.db
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.nutritionistId, ctx.nutritionistId), inArray(patients.id, ids)));
    if (owned.length !== ids.length) throw new TRPCError({ code: "NOT_FOUND", message: "Paciente não encontrado." });

    const rows = await ctx.db
      .select({ patientId: patients.id, name: patients.name, phone: patients.phone, token: invites.token })
      .from(invites)
      .innerJoin(patients, eq(patients.id, invites.patientId))
      .where(and(inArray(invites.patientId, ids), eq(invites.status, "pending"), gt(invites.expiresAt, new Date())));
    const byId = new Map(rows.map((r) => [r.patientId, r]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }),

  /** Prévia pública: primeiro nome, nutricionista, e-mail mascarado e estado. Nada clínico. */
  preview: publicProcedure.input(z.object({ token: z.string().min(1).max(200) })).query(async ({ ctx, input }): Promise<InvitePreview> => {
    const [row] = await ctx.db
      .select({ invite: invites, patient: patients, profile: profiles, nutritionist: nutritionists, nutritionistEmail: authUsers.email })
      .from(invites)
      .innerJoin(patients, eq(patients.id, invites.patientId))
      .innerJoin(nutritionists, eq(nutritionists.userId, invites.nutritionistId))
      .innerJoin(profiles, eq(profiles.id, nutritionists.userId))
      .innerJoin(authUsers, eq(authUsers.id, nutritionists.userId))
      .where(eq(invites.token, input.token))
      .limit(1);
    if (!row) return EMPTY_PREVIEW;

    const { invite, patient } = row;
    const user = ctx.user;
    const wrongAccount = Boolean(
      user && ((patient.email && patient.email !== user.email) || (patient.userId && patient.userId !== user.id)),
    );
    return {
      state: patient.active ? toDomainInviteStatus(invite, new Date()) : "revogado",
      patientFirstName: firstName(patient.name),
      nutritionist: toDomainNutritionist(row.profile, row.nutritionist, row.nutritionistEmail ?? ""),
      maskedEmail: patient.email ? maskEmail(patient.email) : null,
      remoteCare: patient.remoteCare,
      emailRequired: patient.email !== null,
      wrongAccount,
    };
  }),

  /**
   * Aceite: liga a conta ao paciente e grava os consentimentos do vínculo (LGPD e, no atendimento
   * a distância, TCLE). Só a conta com o e-mail do paciente aceita. Repetir pela mesma conta só
   * completa os consentimentos que faltam.
   */
  accept: authedProcedure
    .input(z.object({ token: z.string().min(1).max(200), termsVersion: z.string(), acceptTcle: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user;
      const now = new Date();
      if (input.termsVersion !== TERMS_VERSION) badRequest("Os termos foram atualizados. Recarregue a página e aceite de novo.");

      return ctx.db.transaction(async (tx) => {
        const [invite] = await tx.select().from(invites).where(eq(invites.token, input.token)).limit(1).for("update");
        if (!invite) throw new TRPCError({ code: "NOT_FOUND", message: "Convite não encontrado." });
        const [patient] = await tx.select().from(patients).where(eq(patients.id, invite.patientId)).limit(1).for("update");
        if (!patient) throw new TRPCError({ code: "NOT_FOUND", message: "Convite não encontrado." });

        const status = toDomainInviteStatus(invite, now);
        const sameUser = status === "aceito" && patient.userId === user.id;
        if (status === "revogado" || !patient.active) badRequest("Este convite não está mais disponível.");
        if (status === "expirado") badRequest("Este convite expirou. Peça um novo a quem acompanha você.");
        if (status === "aceito" && !sameUser) badRequest("Este convite já foi aceito.");
        if (patient.email && patient.email !== user.email) {
          badRequest(`Este convite foi enviado para ${maskEmail(patient.email)}; entre com esse e-mail.`);
        }
        if (patient.userId && patient.userId !== user.id) badRequest("Este convite já foi aceito por outra conta.");
        if (patient.remoteCare && !input.acceptTcle) badRequest("Para o atendimento a distância, aceite o TCLE.");

        // Sem e-mail no cadastro, o paciente passa a usar o da conta (único entre os pacientes do nutricionista).
        let email = patient.email;
        if (!email) {
          const [taken] = await tx
            .select({ id: patients.id })
            .from(patients)
            .where(and(eq(patients.nutritionistId, patient.nutritionistId), eq(patients.email, user.email)))
            .limit(1);
          if (taken) badRequest("Este e-mail já está em outro cadastro. Fale com quem acompanha você.");
          email = user.email;
        }

        await tx
          .insert(profiles)
          .values({ id: user.id, fullName: patient.name, defaultArea: "patient", onboardedAt: now })
          .onConflictDoNothing();
        await tx.update(patients).set({ userId: user.id, email }).where(eq(patients.id, patient.id));

        const actor = { userId: user.id, area: "patient" as const };
        if (status === "pendente") {
          await tx.update(invites).set({ status: "accepted", acceptedAt: now, acceptedBy: user.id }).where(eq(invites.id, invite.id));
          await audit(tx, { actor, action: "invite.accepted", resourceType: "invite", resourceId: invite.id, patientId: patient.id });
        }

        const existing = await tx
          .select({ kind: consents.kind, patientId: consents.patientId })
          .from(consents)
          .where(and(eq(consents.userId, user.id), isNull(consents.revokedAt)));
        const has = (kind: "lgpd" | "tcle", patientId: string | null) => existing.some((c) => c.kind === kind && c.patientId === patientId);
        const wanted: { kind: "lgpd" | "tcle"; patientId: string | null }[] = [
          { kind: "lgpd", patientId: null },
          { kind: "lgpd", patientId: patient.id },
          ...(patient.remoteCare ? [{ kind: "tcle" as const, patientId: patient.id }] : []),
        ];
        for (const c of wanted) {
          if (has(c.kind, c.patientId)) continue;
          const [created] = await tx
            .insert(consents)
            .values({ userId: user.id, patientId: c.patientId, kind: c.kind, termsVersion: TERMS_VERSION, acceptedAt: now })
            .onConflictDoNothing()
            .returning({ id: consents.id });
          // Aceite do cadastro gravado ao mesmo tempo pelo onboarding: o índice único deixa só um.
          if (!created) continue;
          await audit(tx, {
            actor,
            action: "consent.granted",
            resourceType: "consent",
            resourceId: created.id,
            patientId: c.patientId,
            metadata: { kind: c.kind, termsVersion: TERMS_VERSION },
          });
        }
        return { patientId: patient.id };
      });
    }),
});
