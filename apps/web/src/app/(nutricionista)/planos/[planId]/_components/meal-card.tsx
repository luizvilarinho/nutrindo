"use client";

import { ArrowDown, ArrowUp, BookmarkPlus, ChevronDown, Copy, CopyPlus, ListPlus, Star, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { MacroLabel } from "@/components/domain/macro-label";
import { Badge } from "@/components/ui/badge";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { fmtKcal, fmtNumber } from "@/lib/format";
import type { ResolvedMeal, ResolvedOption } from "@nutrindo/core";
import {
  type NutrientSum,
  MAX_EXTRA_OPTIONS,
  addBlankOption,
  duplicateMeal,
  duplicateMealOption,
  duplicateOption,
  mapMeal,
  moveMeal,
  moveOption,
  promoteMealOption,
  removeMeal,
  removeOption,
} from "@nutrindo/core";
import { isEmptyMeal, signed } from "../_lib/plan-view";
import { useBuilder } from "./builder-context";
import { ItemList } from "./item-list";

function KcalSummary({ totals, className }: { totals: NutrientSum; className?: string }) {
  const missing = totals.missing.kcal;
  return (
    <span className={cn("flex items-center gap-2 type-body-sm tabular-nums", className)}>
      <span className="font-medium text-text">{fmtKcal(totals.totals.kcal)}</span>
      {missing.length > 0 && (
        <span className="flex items-center gap-2 text-warning-text" title={`Total incompleto: ${missing.join(", ")}`}>
          <TriangleAlert aria-hidden="true" className="size-4" />
          parcial
        </span>
      )}
    </span>
  );
}

/**
 * O botão do menu some junto com o que foi excluído: leva o foco ao primeiro campo ou botão de `el`
 * (lido antes da exclusão) depois que o diálogo de confirmação fecha.
 */
function focusWithin(el: Element | null | undefined) {
  requestAnimationFrame(() => el?.querySelector<HTMLElement>("input, button")?.focus());
}

const MACROS = ["proteinG", "carbsG", "fatG"] as const;

/** "P 32 g · C 45 g · G 12 g" da refeição ou opção, em etiquetas; "—" sem alimentos. Quebra a linha em tela estreita. */
function MacroSummary({ totals, empty }: { totals: NutrientSum; empty: boolean }) {
  return (
    <span className="flex flex-wrap items-center justify-end gap-2 type-caption tabular-nums">
      {MACROS.map((key) => {
        const missing = totals.missing[key];
        return (
          <span key={key} className="flex items-center gap-2 whitespace-nowrap">
            <MacroLabel macro={key} letter>
              {empty ? "—" : `${fmtNumber(Math.round(totals.totals[key]))} g`}
            </MacroLabel>
            {!empty && missing.length > 0 && (
              <span className="flex items-center gap-2 text-warning-text" title={`Total incompleto: ${missing.join(", ")}`}>
                <TriangleAlert aria-hidden="true" className="size-4" />
                parcial
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

type Props = {
  resolved: ResolvedMeal;
  index: number;
  count: number;
};

/** Card de uma refeição no construtor (ou na versão publicada, sem edição). */
export function MealCard({ resolved, index, count }: Props) {
  const { readOnly, edit, remove: removeWithUndo, confirm, saveMealAsTemplate } = useBuilder();
  const meal = resolved.meal;
  const hasOptions = meal.options.length > 0;
  const canAddOption = meal.options.length < MAX_EXTRA_OPTIONS;
  const headingId = `meal-${meal.id}-title`;

  const menu: MenuItem[] = [
    { label: "Mover para cima", icon: ArrowUp, disabled: index === 0, onSelect: () => edit((p) => moveMeal(p, meal.id, -1)) },
    { label: "Mover para baixo", icon: ArrowDown, disabled: index === count - 1, onSelect: () => edit((p) => moveMeal(p, meal.id, 1)) },
    { label: "Duplicar refeição", icon: Copy, onSelect: () => edit((p) => duplicateMeal(p, meal.id)) },
    {
      label: "Adicionar opção: duplicar a Opção 1",
      icon: CopyPlus,
      disabled: !canAddOption,
      onSelect: () => edit((p) => duplicateMealOption(p, meal.id)),
    },
    {
      label: "Adicionar opção em branco",
      icon: ListPlus,
      disabled: !canAddOption,
      onSelect: () => edit((p) => addBlankOption(p, meal.id).plan),
    },
    { label: "Salvar refeição como modelo", icon: BookmarkPlus, onSelect: () => saveMealAsTemplate(meal.id) },
    {
      label: "Excluir refeição",
      icon: Trash2,
      tone: "danger",
      onSelect: () => {
        // Próximo bloco da coluna: a refeição seguinte ou "Adicionar refeição".
        const section = document.getElementById(`meal-${meal.id}`);
        const next = section?.nextElementSibling ?? section?.previousElementSibling;
        // Refeição sem nenhum alimento sai sem confirmação, com "Desfazer".
        if (isEmptyMeal(meal)) {
          removeWithUndo((p) => removeMeal(p, meal.id), `Refeição "${meal.name}" removida.`);
          focusWithin(next);
          return;
        }
        confirm({
          title: "Excluir refeição?",
          description: `"${meal.name}" e os alimentos dela saem do rascunho.`,
          confirmLabel: "Excluir refeição",
          onConfirm: () => {
            edit((p) => removeMeal(p, meal.id));
            focusWithin(next);
          },
        });
      },
    },
  ];

  return (
    <section
      id={`meal-${meal.id}`}
      aria-labelledby={headingId}
      // Somente leitura não tem menus suspensos: dá para cortar a última linha no canto arredondado.
      className={cn("@container flex min-w-0 scroll-mt-24 flex-col rounded-md border border-border bg-surface", readOnly && "overflow-hidden")}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4 sm:px-6">
        {/* Base de 256px: em coluna estreita o nome quebra a linha em vez de ser cortado. */}
        <div className="flex min-w-0 flex-[1_1_256px] flex-wrap items-center gap-x-4 gap-y-2">
          {readOnly ? (
            <>
              <h2 id={headingId} className="type-h4">
                {meal.name}
              </h2>
              <span className="type-body-sm tabular-nums text-text-tertiary">{meal.time}</span>
            </>
          ) : (
            <>
              <h2 id={headingId} className="sr-only">
                {meal.name}
              </h2>
              <input
                aria-label="Nome da refeição"
                value={meal.name}
                maxLength={60}
                onChange={(e) => edit((p) => mapMeal(p, meal.id, (m) => ({ ...m, name: e.target.value })))}
                onBlur={(e) => {
                  if (!e.target.value.trim()) edit((p) => mapMeal(p, meal.id, (m) => ({ ...m, name: "Refeição" })));
                }}
                className="-mx-2 h-10 min-w-40 flex-1 rounded-sm border border-transparent bg-transparent px-2 type-h4 hover:border-border focus:border-primary sm:max-w-80"
              />
              <input
                type="time"
                aria-label={`Horário de ${meal.name}`}
                value={meal.time}
                onChange={(e) => e.target.value && edit((p) => mapMeal(p, meal.id, (m) => ({ ...m, time: e.target.value })))}
                className="h-10 rounded-sm border border-border-strong bg-surface px-2 type-body-sm tabular-nums text-text focus:border-primary"
              />
            </>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex min-w-0 flex-col items-end gap-1">
            <KcalSummary totals={resolved.totals} />
            <MacroSummary totals={resolved.totals} empty={resolved.items.length === 0} />
            {hasOptions && (
              <span className="type-caption text-text-tertiary">
                Opção 1 · +{meal.options.length} {meal.options.length === 1 ? "opção" : "opções"}
              </span>
            )}
          </span>
          {!readOnly && <Menu label={`Opções da refeição ${meal.name}`} items={menu} />}
        </div>
      </div>

      {hasOptions && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2 sm:px-6">
          <span className="type-body-sm font-semibold text-text">Opção 1</span>
          <Badge tone="success">Conta no total do dia</Badge>
        </div>
      )}
      <ItemList
        meal={meal}
        optionId={null}
        items={meal.items}
        resolved={resolved.items}
        notes={meal.notes}
        emptyText="Adicione os alimentos desta refeição."
        listName={meal.name}
      />

      {resolved.options.map((o, i) => (
        <OptionBlock
          key={o.option.id}
          option={o}
          index={i}
          resolved={resolved}
          canAdd={canAddOption}
          collapsedByDefault={meal.options.length >= 2}
          onRemove={() => {
            const remove = () => {
              removeWithUndo((p) => removeOption(p, meal.id, o.option.id), `${o.label} removida.`);
              focusWithin(document.getElementById(`meal-${meal.id}`));
            };
            if (o.option.items.length === 0) remove();
            else
              confirm({
                title: `Remover a ${o.label}?`,
                description: `Os alimentos da ${o.label} de "${meal.name}" saem do rascunho.`,
                confirmLabel: "Remover opção",
                onConfirm: remove,
              });
          }}
        />
      ))}
    </section>
  );
}

type OptionProps = {
  option: ResolvedOption;
  index: number;
  resolved: ResolvedMeal;
  canAdd: boolean;
  collapsedByDefault: boolean;
  onRemove: () => void;
};

function OptionBlock({ option, index, resolved, canAdd, collapsedByDefault, onRemove }: OptionProps) {
  const { readOnly, edit } = useBuilder();
  const [open, setOpen] = useState(!collapsedByDefault || option.items.length === 0);
  const meal = resolved.meal;
  const kcal = option.totals.totals.kcal;
  const base = resolved.totals.totals.kcal;
  const diffKnown = option.totals.missing.kcal.length === 0 && resolved.totals.missing.kcal.length === 0 && option.items.length > 0;
  const bodyId = `${option.option.id}-body`;

  const menu: MenuItem[] = [
    { label: "Tornar principal", icon: Star, onSelect: () => edit((p) => promoteMealOption(p, meal.id, option.option.id)) },
    { label: "Duplicar opção", icon: CopyPlus, disabled: !canAdd, onSelect: () => edit((p) => duplicateOption(p, meal.id, option.option.id)) },
    { label: "Mover para cima", icon: ArrowUp, disabled: index === 0, onSelect: () => edit((p) => moveOption(p, meal.id, option.option.id, -1)) },
    {
      label: "Mover para baixo",
      icon: ArrowDown,
      disabled: index === meal.options.length - 1,
      onSelect: () => edit((p) => moveOption(p, meal.id, option.option.id, 1)),
    },
    { label: "Remover opção", icon: Trash2, tone: "danger", onSelect: onRemove },
  ];

  return (
    <div className="flex flex-col border-t-2 border-border">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-12 items-center gap-2 text-left sm:min-h-10"
        >
          <ChevronDown aria-hidden="true" className={cn("size-4 text-text-secondary transition-transform duration-200", !open && "-rotate-90")} />
          <span className="type-body-sm font-semibold text-text">{option.label}</span>
          {!open && (
            <span className="type-caption text-text-tertiary">
              {option.items.length} {option.items.length === 1 ? "alimento" : "alimentos"}
            </span>
          )}
        </button>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge tone="neutral">Fora da soma do dia</Badge>
          <span className="flex min-w-0 flex-col items-end gap-1">
            <KcalSummary totals={option.totals} />
            <MacroSummary totals={option.totals} empty={option.items.length === 0} />
            {diffKnown && <span className="type-caption tabular-nums text-text-tertiary">{signed(kcal - base, "kcal")} em relação à Opção 1</span>}
          </span>
          {!readOnly && <Menu label={`Opções da ${option.label} de ${meal.name}`} items={menu} size="sm" />}
        </div>
      </div>
      {open && (
        <div id={bodyId}>
          <ItemList
            meal={meal}
            optionId={option.option.id}
            items={option.option.items}
            resolved={option.items}
            notes={option.option.notes}
            emptyText="Adicione os alimentos desta opção."
            listName={`${option.label} de ${meal.name}`}
          />
        </div>
      )}
    </div>
  );
}
