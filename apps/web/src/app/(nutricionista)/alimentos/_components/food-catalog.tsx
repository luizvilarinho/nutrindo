"use client";

import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Button, buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { searchFoods } from "@/lib/mock/food-search";
import { fmtNumber, fmtNutrient } from "@/lib/format";
import { TACO_CITATION } from "@/lib/mock/seed/foods";
import { useDb } from "@/lib/mock/store";
import type { FoodSource, NutrientKey } from "@/lib/mock/types";
import { foodGroups } from "../_lib/food-groups";
import { FoodSourceBadge } from "./food-source-badge";

const LIMIT = 50;
const NO_GROUP = "__sem-grupo__";

type SourceFilter = "todos" | FoodSource;

const COLUMNS: { key: NutrientKey; label: string; decimals: number }[] = [
  { key: "kcal", label: "kcal", decimals: 0 },
  { key: "proteinG", label: "Prot.", decimals: 1 },
  { key: "carbsG", label: "Carb.", decimals: 1 },
  { key: "fatG", label: "Gord.", decimals: 1 },
  { key: "fiberG", label: "Fibra", decimals: 1 },
];

/** Catálogo TACO + alimentos próprios, com busca tolerante, origem e grupo. */
export function FoodCatalog() {
  const db = useDb();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<SourceFilter>("todos");
  const [group, setGroup] = useState("");

  const tacoCount = db.foods.filter((f) => f.source === "taco").length;
  const ownCount = db.foods.filter((f) => f.source === "proprio").length;
  const pending = db.foods.filter((f) => f.status === "pendente").length;

  const results = searchFoods(db.foods, query, {
    source: source === "todos" ? undefined : source,
    group: group === "" ? undefined : group === NO_GROUP ? null : group,
  });
  const shown = results.slice(0, LIMIT);
  const filtering = query.trim() !== "" || group !== "";
  const newHref = query.trim() ? `/alimentos/novo?nome=${encodeURIComponent(query.trim())}` : "/alimentos/novo";

  return (
    <PageContainer>
      <PageHeader
        title="Alimentos"
        subtitle={
          <span className="tabular-nums">
            {fmtNumber(tacoCount)} da TACO · {fmtNumber(ownCount)} {ownCount === 1 ? "próprio" : "próprios"}
          </span>
        }
        actions={
          <Link href="/alimentos/novo" className={buttonClasses("primary")}>
            <Plus aria-hidden="true" className="size-4" />
            Novo alimento próprio
          </Link>
        }
      />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <Field label="Buscar alimento" className="flex-1">
          <Input type="search" placeholder="Ex.: pão, feijão, frango" value={query} onChange={(e) => setQuery(e.target.value)} />
        </Field>
        <Segmented
          label="Origem"
          value={source}
          onChange={setSource}
          options={[
            { value: "todos", label: "Todos" },
            { value: "taco", label: "TACO" },
            { value: "proprio", label: "Próprios" },
          ]}
          className="w-full sm:w-auto"
          full
        />
        <Field label="Grupo" className="lg:w-72">
          <Select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Todos os grupos</option>
            {foodGroups(db.foods).map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
            <option value={NO_GROUP}>Sem grupo</option>
          </Select>
        </Field>
      </div>

      {results.length === 0 ? (
        source === "proprio" && !filtering ? (
          <EmptyState
            title="Nenhum alimento próprio"
            description="Cadastre alimentos que não estão na TACO, como um produto com rótulo ou uma preparação da casa."
            actions={
              <Link href="/alimentos/novo" className={buttonClasses("primary")}>
                Novo alimento próprio
              </Link>
            }
          />
        ) : (
          <EmptyState
            title="Nenhum alimento encontrado"
            description="Confira a grafia ou tire algum filtro."
            actions={
              <>
                {query.trim() && (
                  <Link href={newHref} className={buttonClasses("secondary")}>
                    Cadastrar &quot;{query.trim()}&quot; como alimento próprio
                  </Link>
                )}
                {filtering && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setQuery("");
                      setGroup("");
                    }}
                  >
                    Limpar filtros
                  </Button>
                )}
              </>
            }
          />
        )
      ) : (
        <>
          {/* Celular: cartões */}
          <ul className="flex flex-col gap-2 sm:hidden">
            {shown.map((f) => (
              <li key={f.id}>
                <Link href={`/alimentos/${f.id}`} className="flex items-center gap-4 rounded-md border border-border bg-surface px-4 py-4">
                  <span className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="line-clamp-2 type-body font-medium text-text">{f.name}</span>
                    <span className="flex items-center gap-2 type-body-sm text-text-secondary">
                      <FoodSourceBadge source={f.source} />
                      <span className="tabular-nums">{fmtNutrient(f.per100g.kcal, 0)} kcal / 100 g</span>
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
                </Link>
              </li>
            ))}
          </ul>

          {/* Tablet e desktop: tabela */}
          <div className="hidden overflow-hidden rounded-md border border-border bg-surface sm:block">
            <table className="w-full table-fixed type-body-sm">
              <caption className="sr-only">Valores por 100 g</caption>
              <thead>
                <tr className="bg-surface-muted text-left text-text-secondary">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Nome
                  </th>
                  <th scope="col" className="w-28 px-4 py-2 font-medium">
                    Origem
                  </th>
                  {COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      scope="col"
                      className={`w-20 px-4 py-2 text-right font-medium ${c.key === "kcal" ? "" : "hidden lg:table-cell"}`}
                    >
                      {c.label}
                    </th>
                  ))}
                  <th scope="col" className="w-12 px-2 py-2">
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => {
                  const href = `/alimentos/${f.id}`;
                  return (
                    <tr key={f.id} onClick={() => router.push(href)} className="h-12 cursor-pointer border-t border-border hover:bg-surface-muted">
                      <td className="px-4 py-2">
                        <Link href={href} className="block truncate font-medium text-text hover:underline" title={f.name}>
                          {f.name}
                        </Link>
                      </td>
                      <td className="px-4 py-2">
                        <FoodSourceBadge source={f.source} />
                      </td>
                      {COLUMNS.map((c) => (
                        <td
                          key={c.key}
                          className={`px-4 py-2 text-right tabular-nums text-text ${c.key === "kcal" ? "" : "hidden lg:table-cell"}`}
                        >
                          {fmtNutrient(f.per100g[c.key], c.decimals)}
                        </td>
                      ))}
                      <td className="px-2 py-2">
                        <ChevronRight aria-hidden="true" className="size-4 text-text-tertiary" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="type-body-sm text-text-secondary" aria-live="polite">
            {results.length > LIMIT ? (
              <>
                Mostrando <span className="tabular-nums">{fmtNumber(LIMIT)}</span> de{" "}
                <span className="tabular-nums">{fmtNumber(results.length)}</span>. Refine a busca para ver outros.
              </>
            ) : (
              <>
                <span className="tabular-nums">{fmtNumber(results.length)}</span> {results.length === 1 ? "alimento" : "alimentos"}. Valores por
                100 g.
              </>
            )}
          </p>
        </>
      )}

      <div className="flex flex-col gap-2 border-t border-border pt-4 type-body-sm text-text-tertiary">
        {pending > 0 && (
          <p>
            {pending === 1
              ? "1 alimento da TACO está em reavaliação e não aparece na busca."
              : `${fmtNumber(pending)} alimentos da TACO estão em reavaliação e não aparecem na busca.`}
          </p>
        )}
        <p>{TACO_CITATION}</p>
      </div>
    </PageContainer>
  );
}
