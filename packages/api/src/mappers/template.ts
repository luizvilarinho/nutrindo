import type { Template } from "@nutrindo/core";
import type { TemplateRow } from "@nutrindo/db";

export function toDomainTemplate(row: TemplateRow): Template {
  return {
    id: row.id,
    kind: row.kind === "plan" ? "plano" : "refeicao",
    name: row.name,
    description: row.description,
    meals: row.content.meals,
    generalNotes: row.content.generalNotes,
    createdAt: row.createdAt.toISOString(),
  };
}
