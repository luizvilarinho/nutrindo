import { TRPCError } from "@trpc/server";
import {
  addDays,
  APP_TIME_ZONE,
  attentionList,
  buildPatientRow,
  careSummary,
  filterPatientRows,
  firstPublishedAt,
  IMPORT_MAX_ROWS,
  patientDataSchema,
  planSummary,
  recentNote,
  sortPatientRows,
  todayIn,
  type InviteResult,
  type PatientRow,
} from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "../audit";
import { assertPatientCapacity } from "../billing/subscriptions";
import { loadCarePackages } from "../care-data";
import { emitConversion, nutritionistOrigin, type ConversionTracker } from "../conversion";
import type { DbExecutor } from "../db";
import { toDomainConsent } from "../mappers/consent";
import { toDomainGoal } from "../mappers/goal";
import { toDomainInvite } from "../mappers/invite";
import { toDomainAnamnesis, toDomainAssessment, toDomainPatient } from "../mappers/patient";
import { assertOwnPatient } from "../ownership";
import {
  adherenceOf,
  buildOverview,
  dietScheduleOf,
  loadCheckInsSince,
  loadLastCheckIns,
  loadLatestInvites,
  loadPlanHeads,
} from "../patient-data";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";
import { inviteUrl, issueInvite, sendInviteEmail, toInviteResult } from "./invites";

const { anamneses, assessments, consents, nutritionists, patientGoals, patientImports, patients } = schema;

/** Observação de check-in nos últimos N dias aparece na linha da lista. */
const LIST_NOTE_DAYS = 3;

const listFilterSchema = z.object({
  query: z.string().max(100).optional(),
  situation: z.enum(["ativos", "inativos", "todos"]).optional(),
  plan: z.enum(["todos", "publicado", "rascunho", "sem-plano", "nao-lido"]).optional(),
  focus: z.enum(["todos", "atencao", "sem-checkin", "pouco-registro", "nao-lido", "sem-plano", "a-receber"]).optional(),
  access: z.enum(["todos", "sem-convite", "convite-pendente", "convite-expirado", "ativo"]).optional(),
  sort: z.enum(["nome", "adesao", "checkin"]).optional(),
});

const DUPLICATE_EMAIL = "Já existe um paciente com este e-mail.";

async function settingsOf(db: DbExecutor, nutritionistId: string) {
  const [row] = await db
    .select({ inactivityDays: nutritionists.inactivityDays, showNumbersByDefault: nutritionists.showNumbersByDefault })
    .from(nutritionists)
    .where(eq(nutritionists.userId, nutritionistId))
    .limit(1);
  return row ?? { inactivityDays: 3, showNumbersByDefault: true };
}

/** Outro paciente da mesma nutricionista já usa o e-mail. */
async function emailTaken(db: DbExecutor, nutritionistId: string, email: string | null, exceptId?: string): Promise<boolean> {
  if (!email) return false;
  const [row] = await db
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.nutritionistId, nutritionistId), eq(patients.email, email), exceptId ? ne(patients.id, exceptId) : undefined))
    .limit(1);
  return Boolean(row);
}

/** Violação de índice único do Postgres (e-mail repetido em corrida). */
function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === "23505" || err?.cause?.code === "23505";
}

function conflictOnDuplicate(e: unknown): never {
  if (isUniqueViolation(e)) throw new TRPCError({ code: "CONFLICT", message: DUPLICATE_EMAIL });
  throw e;
}

/**
 * Nenhum paciente ainda, ativo ou não (paciente não é excluído, só desativado): o próximo é o 1º. Chame depois
 * de `assertPatientCapacity`, que trava a nutricionista, para dois cadastros ao mesmo tempo não contarem os dois.
 */
async function isFirstPatient(tx: DbExecutor, nutritionistId: string): Promise<boolean> {
  const [row] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.nutritionistId, nutritionistId)).limit(1);
  return !row;
}

/** Evento `ativacao` do 1º paciente (manual ou importação), depois do commit. */
function emitFirstPatient(db: DbExecutor, conversions: ConversionTracker | null | undefined, nutritionistId: string): Promise<void> {
  return emitConversion(conversions, async () => ({
    name: "ativacao",
    props: { tipo: "paciente", origem: await nutritionistOrigin(db, nutritionistId) },
  }));
}

/**
 * Linhas de todos os pacientes da nutricionista (sem filtro), com a lista de atenção. Carrega tudo em
 * lote (sem consulta por paciente). Usado pela lista de pacientes e pelo Início.
 */
export async function loadPatientRows(db: DbExecutor, nutritionistId: string, now: Date) {
  const [settings, patientRows] = await Promise.all([
    settingsOf(db, nutritionistId),
    db.select().from(patients).where(eq(patients.nutritionistId, nutritionistId)),
  ]);
  const ids = patientRows.map((p) => p.id);
  const since = addDays(todayIn(APP_TIME_ZONE, now), -6);
  const [plansById, invitesById, lastById, recentById, careById] = await Promise.all([
    loadPlanHeads(db, ids),
    loadLatestInvites(db, ids),
    loadLastCheckIns(db, ids),
    loadCheckInsSince(db, ids, since),
    loadCarePackages(db, ids, { onlyOpen: true }),
  ]);

  const inputs = patientRows.map((p) => {
    const plans = plansById.get(p.id) ?? [];
    const inviteRow = invitesById.get(p.id);
    const invite = inviteRow ? toDomainInvite(inviteRow, now) : null;
    const summary = planSummary(plans);
    const recent = recentById.get(p.id) ?? [];
    return {
      patient: { ...p, invite },
      plans,
      summary,
      recent,
      lastCheckIn: lastById.get(p.id) ?? null,
      adherence7: adherenceOf(plans, recent, 7, now),
    };
  });
  const attention = attentionList(
    inputs.map((x) => ({
      patient: x.patient.id,
      active: x.patient.active,
      current: x.summary.current,
      lastCheckInAt: x.lastCheckIn?.at ?? null,
      adherence7: x.adherence7,
      firstPublishedAt: firstPublishedAt(x.plans),
      hasDietOn: dietScheduleOf(x.plans).hasDietOn,
      invite: x.patient.invite,
    })),
    { inactivityDays: settings.inactivityDays, now, tz: APP_TIME_ZONE },
  );
  const attentionById = new Map(attention.map((e) => [e.patient, e]));

  const rows: PatientRow[] = inputs.map((x) =>
    buildPatientRow({
      patient: x.patient,
      plans: x.summary,
      lastCheckIn: x.lastCheckIn,
      adherence7: x.adherence7,
      attention: attentionById.get(x.patient.id) ?? null,
      recentNote: recentNote(x.recent, LIST_NOTE_DAYS, now, APP_TIME_ZONE),
      dueCents: careSummary(careById.get(x.patient.id) ?? []).dueCents,
    }),
  );
  return { settings, patients: patientRows, plansById, recentById, rows, attention };
}

export const patientsRouter = createTRPCRouter({
  /**
   * Lista com filtros e ordem do core. Carrega tudo em lote (sem consulta por paciente).
   * Junto vão o prazo de inatividade da nutricionista e quantos precisam de atenção (rótulos dos filtros).
   */
  list: nutritionistProcedure.input(listFilterSchema).query(async ({ ctx, input }) => {
    const { settings, rows, attention } = await loadPatientRows(ctx.db, ctx.nutritionistId, new Date());
    return {
      rows: sortPatientRows(filterPatientRows(rows, input), input.sort),
      inactivityDays: settings.inactivityDays,
      attentionCount: attention.length,
    };
  }),

  /** Paciente com convite, consentimentos, anamnese, avaliações, metas (mais antiga primeiro), o resumo e o saldo de consultas. */
  get: nutritionistProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const now = new Date();
    const row = await assertOwnPatient(ctx.db, ctx.nutritionistId, input.id);
    const ids = [row.id];
    const since = addDays(todayIn(APP_TIME_ZONE, now), -6);
    const [settings, consentRows, [anamnesis], assessmentRows, goalRows, plansById, invitesById, lastById, recentById, careById] = await Promise.all([
      settingsOf(ctx.db, ctx.nutritionistId),
      ctx.db
        .select()
        .from(consents)
        .where(and(eq(consents.patientId, row.id), isNull(consents.revokedAt)))
        .orderBy(asc(consents.acceptedAt)),
      ctx.db.select().from(anamneses).where(eq(anamneses.patientId, row.id)).limit(1),
      ctx.db.select().from(assessments).where(eq(assessments.patientId, row.id)).orderBy(asc(assessments.date), asc(assessments.createdAt)),
      ctx.db.select().from(patientGoals).where(eq(patientGoals.patientId, row.id)).orderBy(asc(patientGoals.createdAt)),
      loadPlanHeads(ctx.db, ids),
      loadLatestInvites(ctx.db, ids),
      loadLastCheckIns(ctx.db, ids),
      loadCheckInsSince(ctx.db, ids, since),
      loadCarePackages(ctx.db, ids, { onlyOpen: true }),
    ]);
    const inviteRow = invitesById.get(row.id);
    const patient = toDomainPatient({
      row,
      showNumbersByDefault: settings.showNumbersByDefault,
      invite: inviteRow ? toDomainInvite(inviteRow, now) : null,
      consents: consentRows.map(toDomainConsent),
      anamnesis: anamnesis ? toDomainAnamnesis(anamnesis) : null,
      assessments: assessmentRows.map(toDomainAssessment),
      goals: goalRows.map(toDomainGoal),
    });
    const overview = buildOverview({
      plans: plansById.get(row.id) ?? [],
      recent: recentById.get(row.id) ?? [],
      lastCheckIn: lastById.get(row.id) ?? null,
      patient,
      now,
    });
    return { patient, overview, care: careSummary(careById.get(row.id) ?? []) };
  }),

  /** Total e ativos (contrato com a Equipe Beta: "Meu plano"). */
  count: nutritionistProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db
      .select({ total: count(), active: sql<number>`count(*) filter (where ${patients.active})`.mapWith(Number) })
      .from(patients)
      .where(eq(patients.nutritionistId, ctx.nutritionistId));
    return { total: row?.total ?? 0, active: row?.active ?? 0 };
  }),

  create: nutritionistProcedure
    .input(z.object({ data: patientDataSchema, invite: z.enum(["email", "link", "nenhum"]) }))
    .mutation(async ({ ctx, input }) => {
      const { data } = input;
      if (input.invite === "email" && !data.email) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Para enviar o convite por e-mail, informe o e-mail do paciente." });
      }
      const now = new Date();
      const { patient, invite, first } = await ctx.db
        .transaction(async (tx) => {
          if (await emailTaken(tx, ctx.nutritionistId, data.email)) throw new TRPCError({ code: "CONFLICT", message: DUPLICATE_EMAIL });
          await assertPatientCapacity(tx, ctx.nutritionistId, 1, now);
          const first = await isFirstPatient(tx, ctx.nutritionistId);
          const settings = await settingsOf(tx, ctx.nutritionistId);
          const [patient] = await tx
            .insert(patients)
            .values({ ...data, nutritionistId: ctx.nutritionistId, hideNumbers: !settings.showNumbersByDefault })
            .returning();
          const invite =
            input.invite === "nenhum" ? null : await issueInvite(tx, { nutritionistId: ctx.nutritionistId, patient: patient!, channel: input.invite, now });
          return { patient: patient!, invite, first };
        })
        .catch(conflictOnDuplicate);
      if (first) await emitFirstPatient(ctx.db, ctx.conversions, ctx.nutritionistId);

      let result: InviteResult | null = null;
      if (invite) {
        const emailSent =
          input.invite === "email" && patient.email
            ? await sendInviteEmail(ctx.email, {
                to: patient.email,
                patientName: patient.name,
                nutritionistName: ctx.viewer.nutritionist!.name,
                url: inviteUrl(ctx.appUrl, invite.token),
              })
            : false;
        result = toInviteResult(invite, ctx.appUrl, emailSent);
      }
      return { id: patient.id, invite: result };
    }),

  update: nutritionistProcedure.input(z.object({ id: z.uuid(), data: patientDataSchema })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .transaction(async (tx) => {
        await assertOwnPatient(tx, ctx.nutritionistId, input.id);
        if (await emailTaken(tx, ctx.nutritionistId, input.data.email, input.id)) throw new TRPCError({ code: "CONFLICT", message: DUPLICATE_EMAIL });
        await tx.update(patients).set(input.data).where(eq(patients.id, input.id));
      })
      .catch(conflictOnDuplicate);
    return { id: input.id };
  }),

  /** Desativa ou reativa (audita a mudança). */
  setActive: nutritionistProcedure.input(z.object({ id: z.uuid(), active: z.boolean() })).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      const patient = await assertOwnPatient(tx, ctx.nutritionistId, input.id);
      if (patient.active === input.active) return;
      if (input.active) await assertPatientCapacity(tx, ctx.nutritionistId, 1, new Date());
      await tx
        .update(patients)
        .set({ active: input.active, deactivatedAt: input.active ? null : new Date() })
        .where(eq(patients.id, input.id));
      await audit(tx, {
        actor: { userId: ctx.nutritionistId, area: "nutritionist" },
        action: input.active ? "patient.reactivated" : "patient.deactivated",
        resourceType: "patient",
        resourceId: input.id,
        patientId: input.id,
      });
    });
    return { id: input.id };
  }),

  setHideNumbers: nutritionistProcedure.input(z.object({ id: z.uuid(), hide: z.boolean() })).mutation(async ({ ctx, input }) => {
    await assertOwnPatient(ctx.db, ctx.nutritionistId, input.id);
    await ctx.db.update(patients).set({ hideNumbers: input.hide }).where(eq(patients.id, input.id));
    return { id: input.id };
  }),

  /**
   * Importação em lote (uma transação). As linhas chegam já conferidas no navegador e são validadas
   * de novo aqui; qualquer linha inválida ou e-mail repetido recusa o lote inteiro.
   * `rejectedRows`: linhas do arquivo que ficaram de fora na conferência (só para o registro).
   */
  importBatch: nutritionistProcedure
    .input(
      z.object({
        fileName: z.string().trim().min(1).max(200),
        rows: z.array(patientDataSchema).min(1).max(IMPORT_MAX_ROWS),
        rejectedRows: z.number().int().min(0).max(100_000).default(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const emails = input.rows.flatMap((r) => (r.email ? [r.email] : []));
      if (new Set(emails).size !== emails.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "O arquivo tem e-mails repetidos. Confira e envie de novo." });
      }
      const created = await ctx.db
        .transaction(async (tx) => {
          const taken = emails.length
            ? await tx
                .select({ id: patients.id })
                .from(patients)
                .where(and(eq(patients.nutritionistId, ctx.nutritionistId), inArray(patients.email, emails)))
                .limit(1)
            : [];
          if (taken.length > 0) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Algum e-mail do arquivo já está em outro paciente. Confira e envie de novo." });
          }
          await assertPatientCapacity(tx, ctx.nutritionistId, input.rows.length, new Date());
          const first = await isFirstPatient(tx, ctx.nutritionistId);
          const settings = await settingsOf(tx, ctx.nutritionistId);
          const inserted = await tx
            .insert(patients)
            .values(input.rows.map((r) => ({ ...r, nutritionistId: ctx.nutritionistId, hideNumbers: !settings.showNumbersByDefault })))
            .returning({ id: patients.id, name: patients.name });
          const [record] = await tx
            .insert(patientImports)
            .values({
              nutritionistId: ctx.nutritionistId,
              fileName: input.fileName,
              totalRows: input.rows.length + input.rejectedRows,
              acceptedRows: input.rows.length,
              rejectedRows: input.rejectedRows,
            })
            .returning({ id: patientImports.id });
          await audit(tx, {
            actor: { userId: ctx.nutritionistId, area: "nutritionist" },
            action: "import.completed",
            resourceType: "patient_import",
            resourceId: record!.id,
            metadata: { accepted: input.rows.length, rejected: input.rejectedRows },
          });
          return { inserted, first };
        })
        .catch(conflictOnDuplicate);
      if (created.first) await emitFirstPatient(ctx.db, ctx.conversions, ctx.nutritionistId);
      return { created: created.inserted };
    }),
});
