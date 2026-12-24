import { contentOf, type Template } from "@nutrindo/core";
import type { TemplateRow } from "@nutrindo/db";

export function toDomainTemplate(row: TemplateRow): Template {
  return {
    id: row.id,
    kind: row.kind === "plan" ? "plano" : "refeicao",
    name: row.name,
    description: row.description,
    ...contentOf(row.content),
    createdAt: row.createdAt.toISOString(),
  };
}
