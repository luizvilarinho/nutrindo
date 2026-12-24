import { contentOf, type Plan, type PlanHeader, type PlanStatus } from "@nutrindo/core";
import type { PlanRow } from "@nutrindo/db";

const STATUS = { draft: "rascunho", published: "publicado", archived: "arquivado" } as const;

export function toDomainPlanStatus(status: PlanRow["status"]): PlanStatus {
  return STATUS[status];
}

/** Plano sem o documento (listas e resumos), com a primeira leitura do paciente. */
export function toDomainPlanHeader(row: Omit<PlanRow, "content" | "nutritionistId" | "revision">, firstOpenedAt: Date | null): PlanHeader {
  return {
    id: row.id,
    patientId: row.patientId,
    title: row.title,
    status: STATUS[row.status],
    goal: row.goal,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    endsOn: row.endsOn,
    firstOpenedAt: firstOpenedAt?.toISOString() ?? null,
    // O id do plano de origem fica só no banco.
    basedOn: row.basedOn ? { kind: row.basedOn.kind, name: row.basedOn.name } : null,
  };
}

/** Plano com o documento (refeições, dietas e orientações vêm do `content`). */
export function toDomainPlan(row: PlanRow, firstOpenedAt: Date | null): Plan {
  return { ...toDomainPlanHeader(row, firstOpenedAt), ...contentOf(row.content) };
}

/** Plano que sai para o paciente (área do paciente e PDF): sem a origem, que pode citar outro paciente. */
export function toSharedPlan(row: PlanRow, firstOpenedAt: Date | null): Plan {
  return { ...toDomainPlan(row, firstOpenedAt), basedOn: null };
}
