"use client";

import { ChevronRight, Repeat, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { BuiltInBadge } from "@/components/domain/built-in-badge";
import { MacroLabel } from "@/components/domain/macro-label";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Menu } from "@/components/ui/menu";
import { PageSkeleton } from "@/components/ui/skeleton";
import { isNotFound } from "@/lib/api/errors";
import { useFoodsMap } from "@/lib/api/foods";
import { useTemplate } from "@/lib/api/templates";
import { cn } from "@/lib/cn";
import { fmtDateFull, fmtGrams, fmtKcal, fmtNumber, fmtNutrient, fmtPercent } from "@/lib/format";
import {
  weekdaysText,
  isPartial,
  macroPercents,
  mealFoodIds,
  NUTRIENT_LABELS,
  type NutrientSum,
  type ResolvedItem,
  type ResolvedMeal,
  type ResolvedPlanItem,
} from "@nutrindo/core";
import { summarizeTemplate, TEMPLATE_KIND_LABELS } from "../_lib/template-summary";
import { TemplateDialogs, type TemplateAction } from "./template-dialogs";

function PartialBadge({ names }: { names: string[] }) {
  return (
    <Badge tone="warning" icon={TriangleAlert} title={`Sem dado: ${names.join(", ")}`}>
      parcial
    </Badge>
  );
}

function Stat({ label, value, extra, missing }: { label: ReactNode; value: string; extra?: string; missing: string[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <dt className="type-body-sm text-text-secondary">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2">
        <span className="type-h4 tabular-nums">{value}</span>
        {extra && <span className="type-body-sm tabular-nums text-text-tertiary">{extra}</span>}
        {missing.length > 0 && <PartialBadge names={missing} />}
      </dd>
    </div>
  );
}

function Summary({ sum }: { sum: NutrientSum }) {
  const { totals, missing } = sum;
  const pct = macroPercents(totals, totals.kcal || undefined);
  return (
    <Card>
      <CardHeader title="Resumo nutricional" description="Valores estimados com os dados atuais do catálogo." />
      <dl className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Energia" value={fmtKcal(totals.kcal)} missing={missing.kcal} />
        <Stat
          label={<MacroLabel macro="proteinG" size="md">Proteínas</MacroLabel>}
          value={fmtGrams(totals.proteinG, 0)}
          extra={fmtPercent(pct.protein)}
          missing={missing.proteinG}
        />
        <Stat
          label={<MacroLabel macro="carbsG" size="md">Carboidratos</MacroLabel>}
          value={fmtGrams(totals.carbsG, 0)}
          extra={fmtPercent(pct.carbs)}
          missing={missing.carbsG}
        />
        <Stat
          label={<MacroLabel macro="fatG" size="md">Gorduras</MacroLabel>}
          value={fmtGrams(totals.fatG, 0)}
          extra={fmtPercent(pct.fat)}
          missing={missing.fatG}
        />
        <Stat label="Fibras" value={fmtGrams(totals.fiberG, 0)} missing={missing.fiberG} />
      </dl>
    </Card>
  );
}

const MACRO_KEYS = ["proteinG", "carbsG", "fatG"] as const;
const MACRO_ABBR = { proteinG: "Prot. g", carbsG: "Carb. g", fatG: "Gord. g" } as const;

function missingText(item: ResolvedItem): string | null {
  if (!item.found) return "não está mais no catálogo";
  if (item.missing.length === 0) return null;
  return `sem ${item.missing.map((k) => NUTRIENT_LABELS[k].toLowerCase()).join(", ")} informad${item.missing.length > 1 ? "os" : "o"}`;
}

function ItemRow({ item, alt = false }: { item: ResolvedItem; alt?: boolean }) {
  const note = missingText(item);
  const cell = cn("px-4 py-2 text-right whitespace-nowrap tabular-nums", alt ? "text-text-tertiary" : "text-text");
  return (
    <tr className={cn("border-t border-border", alt && "bg-surface-muted/50")}>
      <td className={cn("max-w-0 px-4 py-2", alt && "pl-8")}>
        <div className="flex min-w-0 items-start gap-2">
          {alt && <Repeat aria-hidden="true" className="mt-1 size-4 shrink-0 text-text-tertiary" />}
          <div className="min-w-0">
            <p className={cn("truncate", alt ? "text-text-secondary" : "text-text")} title={item.name}>
              {alt ? `ou ${item.name}` : item.name}
            </p>
            {alt && <p className="type-caption text-text-tertiary">Substituição · fora da soma</p>}
            {note && <p className="type-caption text-warning-text">{note}</p>}
          </div>
        </div>
      </td>
      <td className={cn(cell, "text-left")}>
        {item.measureText ?? fmtGrams(item.grams)}
        {item.measureText && <span className="text-text-tertiary sm:hidden"> ({fmtGrams(item.grams)})</span>}
      </td>
      <td className={cn(cell, "hidden sm:table-cell")}>{fmtGrams(item.grams)}</td>
      <td className={cell}>{fmtNutrient(item.nutrients.kcal, 0)}</td>
      {MACRO_KEYS.map((k) => (
        <td key={k} className={cn(cell, "hidden sm:table-cell")}>
          {fmtNutrient(item.nutrients[k])}
        </td>
      ))}
    </tr>
  );
}

function ItemsTable({ items, totals }: { items: ResolvedPlanItem[]; totals: NutrientSum }) {
  if (items.length === 0) return <p className="px-4 pb-4 type-body-sm text-text-secondary sm:px-6">Sem alimentos</p>;
  const head = "px-4 py-2 text-right font-medium";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[320px] type-body-sm">
        <thead>
          <tr className="bg-surface-muted text-left text-text-secondary">
            <th scope="col" className="w-1/2 px-4 py-2 font-medium">
              Alimento
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Quantidade
            </th>
            <th scope="col" className={cn(head, "hidden sm:table-cell")}>
              Gramas
            </th>
            <th scope="col" className={head}>
              kcal
            </th>
            {MACRO_KEYS.map((k) => (
              <th key={k} scope="col" className={cn(head, "hidden sm:table-cell")}>
                <MacroLabel macro={k}>{MACRO_ABBR[k]}</MacroLabel>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <ItemRowGroup key={item.id} item={item} />
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border-strong font-medium text-text">
            <td className="px-4 py-2">Total</td>
            <td className="px-4 py-2 sm:hidden" colSpan={1}>
              <span className="flex flex-wrap gap-2">
                {MACRO_KEYS.map((k) => (
                  <MacroLabel key={k} macro={k} letter>
                    {fmtNumber(totals.totals[k])} g
                  </MacroLabel>
                ))}
              </span>
            </td>
            <td className="hidden sm:table-cell" />
            <td className="hidden sm:table-cell" />
            <td className="px-4 py-2 text-right tabular-nums">{fmtNumber(totals.totals.kcal)}</td>
            {MACRO_KEYS.map((k) => (
              <td key={k} className="hidden px-4 py-2 text-right tabular-nums sm:table-cell">
                {fmtNumber(totals.totals[k], 1)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function ItemRowGroup({ item }: { item: ResolvedPlanItem }) {
  return (
    <>
      <ItemRow item={item} />
      {item.substitutions.map((s) => (
        <ItemRow key={s.id} item={s} alt />
      ))}
    </>
  );
}

function MealCard({ m }: { m: ResolvedMeal }) {
  const hasOptions = m.options.length > 0;
  return (
    <Card padding="flush" as="article">
      <div className="flex flex-wrap items-start justify-between gap-4 px-4 py-4 sm:px-6">
        <div className="flex min-w-0 items-baseline gap-4">
          <span className="type-body tabular-nums text-text-secondary">{m.meal.time}</span>
          <div className="min-w-0">
            <h2 className="type-h4">{m.meal.name}</h2>
            {hasOptions && (
              <p className="type-body-sm text-text-tertiary">
                Opção 1 · +{m.options.length} {m.options.length === 1 ? "opção" : "opções"}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasOptions && <Badge tone="success">Conta no total do dia</Badge>}
          <span className="type-body font-medium tabular-nums text-text">{fmtKcal(m.totals.totals.kcal)}</span>
          {isPartial(m.totals.missing, "kcal") && <PartialBadge names={m.totals.missing.kcal} />}
        </div>
      </div>
      <ItemsTable items={m.items} totals={m.totals} />
      {m.meal.notes && (
        <p className="border-t border-border px-4 py-4 type-body-sm text-text-secondary sm:px-6">
          <span className="font-medium text-text">Orientação: </span>
          {m.meal.notes}
        </p>
      )}
      {m.options.map((o) => (
        <details key={o.option.id} className="group border-t border-border">
          <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-2 type-body-sm sm:px-6 [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden="true" className="size-4 text-text-tertiary transition-transform duration-150 group-open:rotate-90" />
            <span className="font-medium text-text">{o.label}</span>
            <span className="tabular-nums text-text-secondary">
              · {o.items.length} {o.items.length === 1 ? "alimento" : "alimentos"} · {fmtKcal(o.totals.totals.kcal)}
            </span>
            <Badge tone="neutral">Fora da soma do dia</Badge>
          </summary>
          <ItemsTable items={o.items} totals={o.totals} />
          {o.option.notes && (
            <p className="border-t border-border px-4 py-4 type-body-sm text-text-secondary sm:px-6">
              <span className="font-medium text-text">Orientação: </span>
              {o.option.notes}
            </p>
          )}
        </details>
      ))}
    </Card>
  );
}

/** Detalhe somente leitura do modelo (fora nome e descrição). */
export function TemplateDetail({ templateId }: { templateId: string }) {
  const router = useRouter();
  const [action, setAction] = useState<TemplateAction | null>(null);
  const query = useTemplate(templateId);
  const foods = useFoodsMap(query.data ? mealFoodIds(query.data.meals) : []);

  if (isNotFound(query.error)) {
    return (
      <PageContainer>
        <NotFoundState title="Modelo não encontrado" description="Ele pode ter sido excluído." backHref="/modelos" backLabel="Voltar para Modelos" />
      </PageContainer>
    );
  }

  if (query.isPending || foods.isPending) return <PageSkeleton />;
  if (query.isError || foods.isError) {
    return (
      <PageContainer>
        <Card>
          <ErrorState onRetry={() => (query.isError ? query.refetch() : foods.refetch())} />
        </Card>
      </PageContainer>
    );
  }

  const template = query.data;
  const s = summarizeTemplate(foods.map, template);
  const open = (kind: TemplateAction["kind"]) => setAction({ kind, templateId: template.id });

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: "Modelos", href: "/modelos" }, { label: template.kind === "plano" ? "Planos" : "Refeições" }, { label: template.name }]}
        title={template.name}
        badges={
          <>
            <Badge tone={template.kind === "plano" ? "info" : "peach"}>{TEMPLATE_KIND_LABELS[template.kind]}</Badge>
            {template.builtIn ? (
              <BuiltInBadge />
            ) : (
              <span className="type-body-sm text-text-secondary">
                Criado em <span className="tabular-nums">{fmtDateFull(template.createdAt)}</span>
              </span>
            )}
          </>
        }
        subtitle={
          template.description || template.builtIn ? (
            template.description
          ) : (
            <Button variant="ghost" size="sm" className="-ml-2" onClick={() => open("descricao")}>
              Adicionar descrição
            </Button>
          )
        }
        actions={
          <>
            {!template.builtIn && (
              <Menu
                label="Mais ações do modelo"
                items={[
                  { label: "Renomear", onSelect: () => open("renomear") },
                  { label: "Editar descrição", onSelect: () => open("descricao") },
                  { label: "Excluir", tone: "danger", onSelect: () => open("excluir") },
                ]}
              />
            )}
            <Button variant="primary" onClick={() => open("usar")}>
              Usar modelo
            </Button>
          </>
        }
      />

      {s.days.map((d) => (
        <section key={d.id} aria-label={d.id ? `Dieta ${d.name}` : "Refeições"} className="flex flex-col gap-4">
          {d.id && (
            <div className="flex flex-col">
              <h2 className="type-h3 break-words">{d.name}</h2>
              <p className="type-body-sm text-text-secondary">{d.weekdays.length > 0 ? `Aparece em: ${weekdaysText(d.weekdays, "longo")}.` : "Sem dia da semana."}</p>
            </div>
          )}
          <Summary sum={d.plan.totals} />
          {d.plan.meals.length === 0 ? (
            <Card>
              <p className="type-body text-text-secondary">Sem alimentos</p>
            </Card>
          ) : (
            d.plan.meals.map((m) => <MealCard key={m.meal.id} m={m} />)
          )}
        </section>
      ))}

      {template.kind === "plano" && (
        <Card>
          <CardHeader title="Orientações gerais" />
          <p className="type-body whitespace-pre-line text-text-secondary">{template.generalNotes || "Sem orientações gerais."}</p>
        </Card>
      )}

      <p className="type-body-sm text-text-tertiary">Usar este modelo cria uma cópia. Alterar a cópia não altera o modelo.
        {template.builtIn && " É um ponto de partida: ajuste ao paciente e, se quiser guardar a sua versão, salve o plano como modelo."}
      </p>

      <TemplateDialogs
        action={action}
        template={template}
        foods={foods.map}
        onClose={() => setAction(null)}
        onDeleted={() => router.push("/modelos")}
      />
    </PageContainer>
  );
}
