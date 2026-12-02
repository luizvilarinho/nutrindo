import type { PlanHeader } from "@nutrindo/core";
import type { PlanRow } from "@nutrindo/db";

const STATUS = { draft: "rascunho", published: "publicado", archived: "arquivado" } as const;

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
    firstOpenedAt: firstOpenedAt?.toISOString() ?? null,
    basedOn: row.basedOn,
  };
}
