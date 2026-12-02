import type { Anamnesis, Assessment, Consent, Invite, Patient, PatientGoal } from "@nutrindo/core";
import type { AnamnesisRow, AssessmentRow, PatientRow } from "@nutrindo/db";

/** Anamnese do domínio (sem quem editou). */
export function toDomainAnamnesis(row: AnamnesisRow): Anamnesis {
  return {
    objectives: row.objectives,
    routine: row.routine,
    physicalActivity: row.physicalActivity,
    preferences: row.preferences,
    aversions: row.aversions,
    restrictions: row.restrictions,
    professionalNotes: row.professionalNotes,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toDomainAssessment(row: AssessmentRow): Assessment {
  return { id: row.id, date: row.date, weightKg: row.weightKg, heightM: row.heightM };
}

/**
 * Paciente do domínio. `hideNumbers` nulo no banco segue a configuração do nutricionista
 * (`showNumbersByDefault`).
 */
export function toDomainPatient(input: {
  row: PatientRow;
  showNumbersByDefault: boolean;
  invite: Invite | null;
  consents: Consent[];
  anamnesis: Anamnesis | null;
  assessments: Assessment[];
  goals: PatientGoal[];
}): Patient {
  const { row } = input;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    birthDate: row.birthDate,
    sex: row.sex,
    objective: row.objective,
    remoteCare: row.remoteCare,
    active: row.active,
    hideNumbers: row.hideNumbers ?? !input.showNumbersByDefault,
    createdAt: row.createdAt.toISOString(),
    invite: input.invite,
    consents: input.consents,
    anamnesis: input.anamnesis,
    assessments: input.assessments,
    goals: input.goals,
  };
}
