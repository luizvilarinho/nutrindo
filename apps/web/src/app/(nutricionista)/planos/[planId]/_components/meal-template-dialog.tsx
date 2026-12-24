"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { countFoods, insertMeals, matchesText, mealFoodIds, resolveMeals } from "@nutrindo/core";
import { useFoodsMap } from "@/lib/api/foods";
import { useTemplates } from "@/lib/api/templates";
import { fmtGrams, fmtKcal, fmtNumber } from "@/lib/format";
import { useBuilder } from "./builder-context";

type Props = { open: boolean; onClose: () => void; onAdded: (name: string, mealId: string | undefined) => void };

export function MealTemplateDialog(props: Props) {
  return props.open ? <MealTemplateFlow {...props} /> : null;
}

/** "Adicionar refeição de modelo": soma uma cópia da refeição ao fim do rascunho. */
function MealTemplateFlow({ onClose, onAdded }: Props) {
  const { edit, rememberFoods, dayId } = useBuilder();
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const templates = useTemplates("refeicao");
  const all = templates.data ?? [];
  const foods = useFoodsMap(all.flatMap((t) => mealFoodIds(t.meals)));
  const list = all.filter((t) => matchesText(`${t.name} ${t.description}`, query));
  const loading = templates.isPending || foods.isPending;
  const failed = templates.isError || foods.isError;

  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      title="Adicionar refeição de modelo"
      description="A refeição entra no fim da lista, com o horário do modelo. Nada do que já existe é substituído."
      footer={<Button onClick={onClose}>Cancelar</Button>}
    >
      {loading || failed ? (
        failed ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 type-body-sm text-text-secondary">
            Não foi possível carregar os modelos.
            <Button variant="ghost" size="sm" onClick={() => (templates.isError ? templates.refetch() : foods.refetch())}>
              Tentar de novo
            </Button>
          </p>
        ) : (
          <div className="flex flex-col gap-2" aria-busy="true">
            <span className="sr-only">Carregando</span>
            <Skeleton className="h-20 rounded-sm" />
            <Skeleton className="h-20 rounded-sm" />
          </div>
        )
      ) : all.length === 0 ? (
        <p className="type-body-sm text-text-secondary">
          Nenhum modelo de refeição ainda. No construtor, abra o menu da refeição e escolha Salvar refeição como modelo.
        </p>
      ) : (
        <>
          <Field label="Buscar modelo">
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome do modelo" />
          </Field>
          {list.length === 0 && <p className="type-body-sm text-text-secondary">Nenhum modelo encontrado para &ldquo;{query}&rdquo;.</p>}
          <ul className="flex flex-col gap-2">
            {list.map((t) => {
              const r = resolveMeals(foods.map, t.meals);
              const tt = r.totals.totals;
              const partial = r.totals.missing.kcal.length > 0;
              const expanded = openId === t.id;
              return (
                <li key={t.id} className="flex flex-col gap-2 rounded-sm border border-border p-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate type-body font-medium text-text" title={t.name}>
                        {t.name}
                      </span>
                      <span className="type-body-sm tabular-nums text-text-secondary">
                        {fmtKcal(tt.kcal)}
                        {partial && " (parcial)"} · P {fmtNumber(tt.proteinG)} · C {fmtNumber(tt.carbsG)} · G {fmtNumber(tt.fatG)} g ·{" "}
                        {countFoods(t.meals)} alimentos
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setOpenId(expanded ? null : t.id)}>
                        {expanded ? "Ocultar alimentos" : "Ver alimentos"}
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          // Cópia local da refeição (ids novos); o autosave grava no rascunho.
                          let added: string[] = [];
                          rememberFoods(Array.from(foods.map.values()));
                          edit((p) => {
                            const r = insertMeals(p, t.meals, dayId);
                            added = r.mealIds;
                            return r.plan;
                          });
                          onAdded(t.name, added.at(-1));
                          onClose();
                        }}
                      >
                        Adicionar
                      </Button>
                    </div>
                  </div>
                  {expanded && (
                    <ul className="flex flex-col type-body-sm text-text-secondary">
                      {r.meals.flatMap((m) => m.items).map((i) => (
                        <li key={i.id} className="flex justify-between gap-4 border-t border-border py-2">
                          <span className="min-w-0 truncate" title={i.name}>
                            {i.name}
                          </span>
                          <span className="shrink-0 tabular-nums">{i.measureText ? `${i.measureText} (${fmtGrams(i.grams)})` : fmtGrams(i.grams)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Dialog>
  );
}
