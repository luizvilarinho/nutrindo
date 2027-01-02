"use client";

import { ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { BuiltInBadge } from "@/components/domain/built-in-badge";
import { MacroLabel } from "@/components/domain/macro-label";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field, Input, Select } from "@/components/ui/input";
import { Menu } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { PageSkeleton } from "@/components/ui/skeleton";
import { mealFoodIds, normalize, type Template } from "@nutrindo/core";
import { useFoodsMap } from "@/lib/api/foods";
import { useDrafts } from "@/lib/api/plans";
import { useTemplates } from "@/lib/api/templates";
import { fmtDateFull, fmtKcalRange, fmtNumber, plural } from "@/lib/format";
import { summarizeTemplate, type TemplateSummary } from "../_lib/template-summary";
import { TemplateDialogs, type TemplateAction } from "./template-dialogs";

type OriginKey = "todos" | "meus" | "nutrindo";
type SortKey = "recentes" | "nome" | "menos-kcal" | "mais-kcal";

const PAGE = 20;

function sortSummaries(list: TemplateSummary[], sort: SortKey): TemplateSummary[] {
  const out = [...list];
  // "recentes" é a ordem da API: os próprios, do mais novo ao mais antigo, e depois os do Nutrindo.
  if (sort === "nome") out.sort((a, b) => a.template.name.localeCompare(b.template.name, "pt-BR"));
  if (sort === "menos-kcal") out.sort((a, b) => a.kcal - b.kcal);
  if (sort === "mais-kcal") out.sort((a, b) => b.kcal - a.kcal);
  return out;
}

function Energy({ s }: { s: TemplateSummary }) {
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="tabular-nums">{fmtKcalRange(s.kcal, s.kcalMax)}</span>
      {s.partial && (
        <Badge tone="warning" icon={TriangleAlert} title={s.partialText ?? undefined}>
          parcial
        </Badge>
      )}
    </span>
  );
}

/** "8 refeições" ou "2 dietas · 8 refeições". */
function mealsText(s: TemplateSummary): string {
  const meals = plural(s.template.meals.length, "refeição", "refeições");
  return s.days.length > 1 ? `${s.days.length} dietas · ${meals}` : meals;
}

function macros(s: TemplateSummary): string {
  return `${fmtNumber(s.proteinG)} · ${fmtNumber(s.carbsG)} · ${fmtNumber(s.fatG)} g`;
}

/** Biblioteca de modelos: abas Planos/Refeições, busca, ordenação e tabela (cartões no celular). */
export function TemplatesLibrary() {
  const router = useRouter();
  const [kind, setKind] = useState<Template["kind"]>("plano");
  const [query, setQuery] = useState("");
  const [origin, setOrigin] = useState<OriginKey>("todos");
  const [sort, setSort] = useState<SortKey>("recentes");
  const [visible, setVisible] = useState(PAGE);
  const [action, setAction] = useState<TemplateAction | null>(null);

  const list = useTemplates();
  const templates = list.data;
  const foods = useFoodsMap(useMemo(() => (templates ?? []).flatMap((t) => mealFoodIds(t.meals)), [templates]));
  const summaries = useMemo(() => (templates ?? []).map((t) => summarizeTemplate(foods.map, t)), [templates, foods.map]);
  const drafts = useDrafts(templates?.length === 0);
  const ofOrigin = summaries.filter((s) => origin === "todos" || s.template.builtIn === (origin === "nutrindo"));
  const ofKind = ofOrigin.filter((s) => s.template.kind === kind);
  const terms = normalize(query).split(" ").filter(Boolean);
  const filtered = sortSummaries(
    ofKind.filter((s) => terms.every((t) => s.searchText.includes(t))),
    sort,
  );
  const shown = filtered.slice(0, visible);
  const plansCount = ofOrigin.filter((s) => s.template.kind === "plano").length;
  const mealsCount = ofOrigin.length - plansCount;
  const hasBuiltIn = summaries.some((s) => s.template.builtIn);

  /** Modelo do Nutrindo só pode ser usado. */
  const menuItems = ({ id, builtIn }: Template) =>
    builtIn
      ? []
      : [
          { label: "Renomear", onSelect: () => setAction({ kind: "renomear", templateId: id }) },
          { label: "Editar descrição", onSelect: () => setAction({ kind: "descricao", templateId: id }) },
          { label: "Excluir", tone: "danger" as const, onSelect: () => setAction({ kind: "excluir", templateId: id }) },
        ];

  const header = (
    <PageHeader title="Modelos" subtitle="Modelos são cópias reutilizáveis de planos e refeições. Eles não guardam dados de pacientes." />
  );

  if (list.isPending || foods.isPending || (templates?.length === 0 && drafts.isPending)) return <PageSkeleton />;
  if (list.isError || foods.isError) {
    return (
      <PageContainer>
        {header}
        <Card>
          <ErrorState onRetry={() => (list.isError ? list.refetch() : foods.refetch())} />
        </Card>
      </PageContainer>
    );
  }

  if (summaries.length === 0) {
    const draft = drafts.data?.[0];
    return (
      <PageContainer>
        {header}
        <EmptyState
          title="Nenhum modelo ainda"
          description="Monte um plano uma vez e reaproveite. No construtor, use Salvar como modelo para guardar o plano inteiro ou uma refeição."
          actions={
            draft ? (
              <Link href={`/planos/${draft.id}`} className={buttonClasses("primary")}>
                Abrir rascunho mais recente
              </Link>
            ) : (
              <Link href="/pacientes" className={buttonClasses("primary")}>
                Abrir um plano
              </Link>
            )
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {header}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <Segmented
          label="Tipo de modelo"
          value={kind}
          onChange={(v) => {
            setKind(v);
            setVisible(PAGE);
          }}
          options={[
            { value: "plano", label: "Planos", count: plansCount },
            { value: "refeicao", label: "Refeições", count: mealsCount },
          ]}
          className="w-full sm:w-auto"
          full
        />
        <div className="flex flex-1 flex-col gap-4 sm:flex-row sm:items-end">
          <Field label="Buscar modelo" className="flex-1">
            <Input
              type="search"
              placeholder="Nome, descrição ou alimento"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisible(PAGE);
              }}
            />
          </Field>
          {hasBuiltIn && (
            <Field label="Mostrar" className="sm:w-52">
              <Select
                value={origin}
                onChange={(e) => {
                  setOrigin(e.target.value as OriginKey);
                  setVisible(PAGE);
                }}
              >
                <option value="todos">Todos os modelos</option>
                <option value="meus">Meus modelos</option>
                <option value="nutrindo">Modelos do Nutrindo</option>
              </Select>
            </Field>
          )}
          <Field label="Ordenar por" className="sm:w-44">
            <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="recentes">Mais recentes</option>
              <option value="nome">Nome (A–Z)</option>
              <option value="menos-kcal">Menos calorias</option>
              <option value="mais-kcal">Mais calorias</option>
            </Select>
          </Field>
        </div>
      </div>

      {terms.length > 0 && filtered.length > 0 && (
        <p className="type-body-sm text-text-secondary" aria-live="polite">
          <span className="tabular-nums">{fmtNumber(filtered.length)}</span> de{" "}
          {plural(ofKind.length, "modelo", "modelos")}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-md border border-border bg-surface px-4 py-6 sm:px-6">
          {ofKind.length === 0 ? (
            <p className="type-body text-text-secondary">
              {origin === "nutrindo"
                ? "Ainda não há modelos de refeição do Nutrindo."
                : kind === "refeicao"
                  ? "Nenhum modelo de refeição. No construtor, abra o menu da refeição e escolha Salvar refeição como modelo."
                  : "Nenhum modelo de plano. No construtor, use Salvar como modelo para guardar o plano inteiro."}
            </p>
          ) : (
            <div className="flex flex-col items-start gap-2">
              <p className="type-body text-text-secondary">Nenhum modelo com &quot;{query}&quot;.</p>
              <Button variant="ghost" size="sm" onClick={() => setQuery("")}>
                Limpar busca
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Celular: cartões */}
          <ul className="flex flex-col gap-2 sm:hidden">
            {shown.map((s) => {
              const t = s.template;
              return (
                <li key={t.id} className="flex items-start gap-2 rounded-md border border-border bg-surface py-2 pr-2 pl-4">
                  <Link href={`/modelos/${t.id}`} className="flex min-w-0 flex-1 flex-col gap-2 py-2">
                    <span className="flex min-w-0 flex-col">
                      <span className="type-body font-medium text-text">{t.name}</span>
                      {t.builtIn && <BuiltInBadge className="my-1 self-start" />}
                      {t.description && (
                        <span className="truncate type-body-sm text-text-secondary" title={t.description}>
                          {t.description}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 type-body-sm text-text-secondary">
                      <span className="tabular-nums">
                        {kind === "plano" ? mealsText(s) : plural(s.itemCount, "alimento", "alimentos")}
                      </span>
                      <span aria-hidden="true">·</span>
                      <Energy s={s} />
                    </span>
                  </Link>
                  <Menu label={`Ações do modelo ${t.name}`} items={[{ label: "Usar", onSelect: () => setAction({ kind: "usar", templateId: t.id }) }, ...menuItems(t)]} />
                </li>
              );
            })}
          </ul>

          {/* Tablet e desktop: tabela */}
          <div className="hidden rounded-md border border-border bg-surface sm:block">
            <table className="w-full type-body-sm">
              <thead>
                <tr className="bg-surface-muted text-left text-text-secondary">
                  <th scope="col" className="w-full rounded-tl-md px-4 py-2 font-medium">
                    Nome
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    {kind === "plano" ? "Refeições" : "Horário"}
                  </th>
                  {kind === "refeicao" && (
                    <th scope="col" className="hidden px-4 py-2 text-right font-medium lg:table-cell">
                      Itens
                    </th>
                  )}
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Energia
                  </th>
                  <th scope="col" className="hidden px-4 py-2 text-right font-medium lg:table-cell">
                    <span className="inline-flex gap-2">
                      <MacroLabel macro="proteinG" letter />
                      <MacroLabel macro="carbsG" letter />
                      <MacroLabel macro="fatG" letter />
                    </span>
                  </th>
                  <th scope="col" className="hidden px-4 py-2 text-right font-medium xl:table-cell">
                    Criado em
                  </th>
                  <th scope="col" className="rounded-tr-md px-4 py-2">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const t = s.template;
                  const href = `/modelos/${t.id}`;
                  return (
                    <tr key={t.id} onClick={() => router.push(href)} className="cursor-pointer border-t border-border hover:bg-surface-muted">
                      <td className="max-w-0 px-4 py-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <Link href={href} className="block truncate font-medium text-text hover:underline" title={t.name}>
                            {t.name}
                          </Link>
                          {t.builtIn && <BuiltInBadge />}
                        </span>
                        {t.description && (
                          <p className="truncate text-text-secondary" title={t.description}>
                            {t.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap tabular-nums text-text-secondary">
                        {kind === "plano" ? mealsText(s) : (s.time ?? "—")}
                      </td>
                      {kind === "refeicao" && (
                        <td className="hidden px-4 py-2 text-right whitespace-nowrap tabular-nums text-text-secondary lg:table-cell">
                          {plural(s.itemCount, "alimento", "alimentos")}
                        </td>
                      )}
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <Energy s={s} />
                      </td>
                      <td className="hidden px-4 py-2 text-right whitespace-nowrap tabular-nums text-text-secondary lg:table-cell">
                        {macros(s)}
                      </td>
                      <td className="hidden px-4 py-2 text-right whitespace-nowrap tabular-nums text-text-secondary xl:table-cell">
                        {t.builtIn ? "—" : fmtDateFull(t.createdAt)}
                      </td>
                      <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-2">
                          <Button size="sm" onClick={() => setAction({ kind: "usar", templateId: t.id })}>
                            Usar
                          </Button>
                          {!t.builtIn && <Menu label={`Mais ações do modelo ${t.name}`} items={menuItems(t)} size="sm" />}
                          <ChevronRight aria-hidden="true" className="hidden size-4 text-text-tertiary lg:block" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filtered.length > shown.length && (
            <div className="flex justify-center">
              <Button onClick={() => setVisible((v) => v + PAGE)}>Mostrar mais</Button>
            </div>
          )}
        </>
      )}

      <p className="type-body-sm text-text-tertiary">Valores estimados com os dados atuais do catálogo.</p>

      <TemplateDialogs
        action={action}
        template={templates?.find((t) => t.id === action?.templateId)}
        foods={foods.map}
        onClose={() => setAction(null)}
      />
    </PageContainer>
  );
}
