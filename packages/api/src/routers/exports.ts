import { TRPCError } from "@trpc/server";
import { APP_TIME_ZONE, planDays, TACO_CITATION, todayIn, toCsv, type CsvColumn } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { audit } from "../audit";
import { withMeasures } from "../food-data";
import { toDomainCheckIn } from "../mappers/check-in";
import { toDomainConsent } from "../mappers/consent";
import { toDomainGoal } from "../mappers/goal";
import { toDomainInviteStatus } from "../mappers/invite";
import { toDomainAnamnesis, toDomainAssessment, toDomainPatient } from "../mappers/patient";
import { toDomainPlan } from "../mappers/plan";
import { toDomainTemplate } from "../mappers/template";
import { createTRPCRouter, nutritionistProcedure } from "../trpc";

// Exportação completa (RF-14): JSON com tudo e um CSV por entidade tabular. O arquivo .zip é montado
// no navegador. Exige uma entrada recente (senha confirmada ou login novo) e fica registrada.

const { anamneses, assessments, auditEvents, checkIns, consents, foods, invites, nutritionists, patientGoals, patients, planReads, plans, templates } =
  schema;

/** Há quanto tempo, no máximo, a pessoa entrou para poder exportar. */
const RECENT_SIGN_IN_MS = 15 * 60 * 1000;

const EXPORT_ACTION = "export.downloaded";

/** Número com vírgula decimal (o Excel em português lê como número). */
function num(n: number | null | undefined): string {
  return n == null ? "" : String(n).replace(".", ",");
}

function csv<T>(path: string, rows: T[], columns: [string, CsvColumn<T>["value"]][]) {
  return { path, content: toCsv(rows, columns.map(([header, value]) => ({ header, value }))) };
}

export const exportsRouter = createTRPCRouter({
  full: nutritionistProcedure.mutation(async ({ ctx }) => {
    // A entrada recente é a desta sessão (não a última da conta, que pode ter sido em outro aparelho).
    const signedInAt = ctx.user.sessionSignedInAt?.getTime() ?? 0;
    if (Date.now() - signedInAt > RECENT_SIGN_IN_MS) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Para exportar, entre de novo." });
    }
    const me = ctx.nutritionistId;
    const now = new Date();

    const [[settings], patientRows, templateRows, foodRows] = await Promise.all([
      ctx.db
        .select({ inactivityDays: nutritionists.inactivityDays, showNumbersByDefault: nutritionists.showNumbersByDefault })
        .from(nutritionists)
        .where(eq(nutritionists.userId, me))
        .limit(1),
      ctx.db.select().from(patients).where(eq(patients.nutritionistId, me)).orderBy(asc(patients.name)),
      ctx.db.select().from(templates).where(eq(templates.nutritionistId, me)).orderBy(asc(templates.createdAt)),
      ctx.db
        .select()
        .from(foods)
        .where(and(eq(foods.ownerId, me), isNull(foods.deletedAt)))
        .orderBy(asc(foods.name)),
    ]);
    const ids = patientRows.map((p) => p.id);
    const some = ids.length > 0;
    const [inviteRows, consentRows, anamnesisRows, assessmentRows, goalRows, planRows, checkInRows, ownFoods] = await Promise.all([
      some ? ctx.db.select().from(invites).where(inArray(invites.patientId, ids)).orderBy(asc(invites.createdAt)) : [],
      some ? ctx.db.select().from(consents).where(inArray(consents.patientId, ids)).orderBy(asc(consents.acceptedAt)) : [],
      some ? ctx.db.select().from(anamneses).where(inArray(anamneses.patientId, ids)) : [],
      some ? ctx.db.select().from(assessments).where(inArray(assessments.patientId, ids)).orderBy(asc(assessments.date)) : [],
      some ? ctx.db.select().from(patientGoals).where(inArray(patientGoals.patientId, ids)).orderBy(asc(patientGoals.createdAt)) : [],
      some
        ? ctx.db
            .select({ plan: plans, firstOpenedAt: planReads.firstOpenedAt })
            .from(plans)
            .leftJoin(planReads, and(eq(planReads.planId, plans.id), eq(planReads.patientId, plans.patientId)))
            .where(inArray(plans.patientId, ids))
            .orderBy(asc(plans.createdAt))
        : [],
      some ? ctx.db.select().from(checkIns).where(inArray(checkIns.patientId, ids)).orderBy(asc(checkIns.date), asc(checkIns.createdAt)) : [],
      withMeasures(ctx.db, me, foodRows),
    ]);

    const showNumbersByDefault = settings?.showNumbersByDefault ?? true;
    const byPatient = <T extends { patientId: string | null }>(rows: T[], id: string) => rows.filter((r) => r.patientId === id);
    const anamnesisOf = new Map(anamnesisRows.map((a) => [a.patientId, a]));
    const patientList = patientRows.map((row) => {
      const { invite: _invite, ...patient } = toDomainPatient({
        row,
        showNumbersByDefault,
        invite: null,
        consents: byPatient(consentRows, row.id).map(toDomainConsent),
        anamnesis: anamnesisOf.has(row.id) ? toDomainAnamnesis(anamnesisOf.get(row.id)!) : null,
        assessments: byPatient(assessmentRows, row.id).map(toDomainAssessment),
        goals: byPatient(goalRows, row.id).map(toDomainGoal),
      });
      return patient;
    });
    // Convites sem o token: o link de aceite não sai do sistema.
    const inviteList = inviteRows.map((i) => ({
      patientId: i.patientId,
      status: toDomainInviteStatus(i, now),
      channel: i.channel,
      sentAt: (i.sentAt ?? i.createdAt).toISOString(),
      expiresAt: i.expiresAt.toISOString(),
      acceptedAt: i.acceptedAt?.toISOString() ?? null,
    }));
    const planList = planRows.map((r) => toDomainPlan(r.plan, r.firstOpenedAt));
    const checkInList = checkInRows.map(toDomainCheckIn);
    const templateList = templateRows.map(toDomainTemplate);

    const json = {
      geradoEm: now.toISOString(),
      formato: "nutrindo-exportacao/1",
      nutricionista: ctx.viewer.nutritionist,
      configuracoes: settings ?? null,
      pacientes: patientList,
      convites: inviteList,
      planos: planList,
      checkIns: checkInList,
      modelos: templateList,
      alimentosProprios: ownFoods,
      fonteDosValores: TACO_CITATION,
    };

    const files = [
      { path: "nutrindo.json", content: JSON.stringify(json, null, 2) },
      csv("pacientes.csv", patientList, [
        ["id", (p) => p.id],
        ["nome", (p) => p.name],
        ["email", (p) => p.email],
        ["telefone", (p) => p.phone],
        ["data_nascimento", (p) => p.birthDate],
        ["sexo", (p) => p.sex],
        ["objetivo", (p) => p.objective],
        ["atendimento_remoto", (p) => (p.remoteCare ? "sim" : "não")],
        ["ativo", (p) => (p.active ? "sim" : "não")],
        ["cadastrado_em", (p) => p.createdAt],
      ]),
      csv("convites.csv", inviteList, [
        ["paciente_id", (i) => i.patientId],
        ["status", (i) => i.status],
        ["canal", (i) => i.channel],
        ["enviado_em", (i) => i.sentAt],
        ["expira_em", (i) => i.expiresAt],
        ["aceito_em", (i) => i.acceptedAt],
      ]),
      csv("consentimentos.csv", consentRows, [
        ["paciente_id", (c) => c.patientId],
        ["tipo", (c) => c.kind],
        ["versao", (c) => c.termsVersion],
        ["aceito_em", (c) => c.acceptedAt.toISOString()],
        ["revogado_em", (c) => c.revokedAt?.toISOString()],
      ]),
      csv("anamneses.csv", anamnesisRows.map((a) => ({ ...toDomainAnamnesis(a), patientId: a.patientId })), [
        ["paciente_id", (a) => a.patientId],
        ["objetivos", (a) => a.objectives],
        ["rotina", (a) => a.routine],
        ["atividade_fisica", (a) => a.physicalActivity],
        ["preferencias", (a) => a.preferences],
        ["aversoes", (a) => a.aversions],
        ["restricoes", (a) => a.restrictions],
        ["observacoes", (a) => a.professionalNotes],
        ["atualizada_em", (a) => a.updatedAt],
      ]),
      csv("avaliacoes.csv", assessmentRows, [
        ["paciente_id", (a) => a.patientId],
        ["data", (a) => a.date],
        ["peso_kg", (a) => num(a.weightKg)],
        ["altura_m", (a) => num(a.heightM)],
      ]),
      csv("metas.csv", goalRows, [
        ["paciente_id", (g) => g.patientId],
        ["criada_em", (g) => g.createdAt.toISOString()],
        ["kcal", (g) => num(g.kcal)],
        ["proteina_g", (g) => num(g.proteinG)],
        ["carboidrato_g", (g) => num(g.carbsG)],
        ["gordura_g", (g) => num(g.fatG)],
        ["fibra_g", (g) => num(g.fiberG)],
        ["origem", (g) => g.source],
      ]),
      csv("planos.csv", planList, [
        ["id", (p) => p.id],
        ["paciente_id", (p) => p.patientId],
        ["titulo", (p) => p.title],
        ["status", (p) => p.status],
        ["criado_em", (p) => p.createdAt],
        ["publicado_em", (p) => p.publishedAt],
        ["arquivado_em", (p) => p.archivedAt],
        ["aberto_em", (p) => p.firstOpenedAt],
        ["refeicoes", (p) => p.meals.length],
        ["dietas", (p) => planDays(p).length],
        ["fim_do_plano", (p) => p.endsOn],
      ]),
      csv("check-ins.csv", checkInList, [
        ["paciente_id", (c) => c.patientId],
        ["plano_id", (c) => c.planId],
        ["data", (c) => c.date],
        ["refeicao", (c) => c.mealName],
        ["status", (c) => c.status],
        ["observacao", (c) => c.note],
        ["registrado_em", (c) => c.at],
      ]),
      csv("modelos.csv", templateList, [
        ["id", (t) => t.id],
        ["tipo", (t) => t.kind],
        ["nome", (t) => t.name],
        ["descricao", (t) => t.description],
        ["criado_em", (t) => t.createdAt],
        ["dietas", (t) => planDays(t).length],
      ]),
      csv("alimentos-proprios.csv", ownFoods, [
        ["id", (f) => f.id],
        ["nome", (f) => f.name],
        ["grupo", (f) => f.group],
        ["kcal_100g", (f) => num(f.per100g.kcal)],
        ["proteina_g_100g", (f) => num(f.per100g.proteinG)],
        ["carboidrato_g_100g", (f) => num(f.per100g.carbsG)],
        ["gordura_g_100g", (f) => num(f.per100g.fatG)],
        ["fibra_g_100g", (f) => num(f.per100g.fiberG)],
        ["medidas", (f) => f.measures.map((m) => `${m.label} = ${num(m.grams)} g`).join(" | ")],
      ]),
    ];

    await audit(ctx.db, {
      actor: { userId: me, area: "nutritionist" },
      action: EXPORT_ACTION,
      resourceType: "export",
      resourceId: me,
      metadata: { patients: patientList.length, plans: planList.length, checkIns: checkInList.length, files: files.length },
    });

    return { filename: `nutrindo-exportacao-${todayIn(APP_TIME_ZONE, now)}.zip`, files };
  }),

  /** Datas das últimas 5 exportações. */
  recent: nutritionistProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({ at: auditEvents.createdAt })
      .from(auditEvents)
      .where(and(eq(auditEvents.actorUserId, ctx.nutritionistId), eq(auditEvents.action, EXPORT_ACTION)))
      .orderBy(desc(auditEvents.createdAt))
      .limit(5);
    return rows.map((r) => r.at);
  }),
});
