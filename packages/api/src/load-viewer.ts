import { missingConsents, type AppArea, type ConsentKind, type Viewer } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DbExecutor } from "./db";
import { toDomainNutritionist } from "./mappers/nutritionist";

const { consents, nutritionists, patients, profiles } = schema;

/**
 * Monta o viewer em até 3 consultas: perfil com a linha de nutricionista, vínculos como paciente
 * (com o convite que ainda serve) e consentimentos desses vínculos.
 */
export async function loadViewer(db: DbExecutor, user: { id: string; email: string }): Promise<Viewer> {
  const [row] = await db
    .select({ profile: profiles, nutritionist: nutritionists })
    .from(profiles)
    .leftJoin(nutritionists, eq(nutritionists.userId, profiles.id))
    .where(eq(profiles.id, user.id))
    .limit(1);

  const acceptedAt = sql`(select max(i.accepted_at) from invites i where i.patient_id = ${patients.id} and i.status = 'accepted')`;
  const links = await db
    .select({
      patientId: patients.id,
      active: patients.active,
      remoteCare: patients.remoteCare,
      nutritionistName: profiles.fullName,
      accepted: sql<boolean>`exists (select 1 from invites i where i.patient_id = ${patients.id} and i.status = 'accepted')`,
      inviteToken: sql<string | null>`(select i.token from invites i where i.patient_id = ${patients.id}
        and (i.status = 'accepted' or (i.status = 'pending' and i.expires_at > now()))
        order by i.created_at desc limit 1)`,
    })
    .from(patients)
    .innerJoin(profiles, eq(profiles.id, patients.nutritionistId))
    .where(eq(patients.userId, user.id))
    .orderBy(sql`${acceptedAt} desc nulls last`, desc(patients.createdAt));

  const kindsByPatient = new Map<string, { kind: ConsentKind }[]>();
  if (links.length > 0) {
    const rows = await db
      .select({ patientId: consents.patientId, kind: consents.kind })
      .from(consents)
      .where(
        and(
          eq(consents.userId, user.id),
          inArray(
            consents.patientId,
            links.map((l) => l.patientId),
          ),
          isNull(consents.revokedAt),
        ),
      );
    for (const r of rows) {
      if (!r.patientId) continue;
      const list = kindsByPatient.get(r.patientId) ?? [];
      list.push({ kind: r.kind });
      kindsByPatient.set(r.patientId, list);
    }
  }

  const profile = row?.profile ?? null;
  const areas: AppArea[] = [];
  if (row?.nutritionist) areas.push("nutritionist");
  // Todo nutricionista também tem a área do paciente (sem vínculo, ela mostra o estado vazio).
  if (row?.nutritionist || profile?.defaultArea === "patient" || links.length > 0) areas.push("patient");

  return {
    userId: user.id,
    email: user.email,
    profile: profile
      ? {
          fullName: profile.fullName,
          phone: profile.phone,
          defaultArea: profile.defaultArea,
          onboarded: profile.onboardedAt !== null,
        }
      : null,
    nutritionist: profile && row?.nutritionist ? toDomainNutritionist(profile, row.nutritionist, user.email) : null,
    patientLinks: links.map((l) => ({
      patientId: l.patientId,
      nutritionistName: l.nutritionistName,
      active: l.active,
      accepted: l.accepted,
      missingConsents: missingConsents({ consents: kindsByPatient.get(l.patientId) ?? [], remoteCare: l.remoteCare }),
      inviteToken: l.inviteToken,
    })),
    areas,
  };
}
