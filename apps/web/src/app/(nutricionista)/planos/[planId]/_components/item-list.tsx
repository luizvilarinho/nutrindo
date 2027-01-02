"use client";

import { ArrowDown, ArrowUp, Copy, MessageSquareText, Plus, Repeat2, Star, Trash2, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import type { MenuItem } from "@/components/ui/menu";
import {
  type Food,
  type Meal,
  type PlanItem,
  type ResolvedPlanItem,
  addItem,
  addSubstitution,
  createItem,
  createSubstitution,
  duplicateItem,
  mapMeal,
  mapOption,
  moveItem,
  promoteSubstitution,
  removeItem,
  removeSubstitution,
  type RowPath,
} from "@nutrindo/core";
import { useBuilder } from "./builder-context";
import { FoodCombobox } from "./food-combobox";
import { ItemHeader, ItemRow, SubRow } from "./item-row";

const VISIBLE_SUBS = 3;

type Props = {
  meal: Meal;
  /** null = Opção 1 (itens que somam). */
  optionId: string | null;
  items: PlanItem[];
  resolved: ResolvedPlanItem[];
  notes: string;
  emptyText: string;
  /** Nome da lista para leitores de tela ("café da manhã", "Opção 2 do almoço"). */
  listName: string;
};

/** Itens de uma opção da refeição: tabela, substituições, orientação e linha de adicionar. */
export function ItemList({ meal, optionId, items, resolved, notes, emptyText, listName }: Props) {
  const { readOnly, recent, edit, remove, rememberFoods } = useBuilder();
  const searchRef = useRef<HTMLInputElement>(null);
  const subButtonRef = useRef<HTMLButtonElement>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [subMode, setSubMode] = useState(false);
  const [subTarget, setSubTarget] = useState<string | null>(null);
  // Muda ao cancelar a substituição, para a busca voltar vazia.
  const [searchKey, setSearchKey] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [expanded, setExpanded] = useState<string[]>([]);

  const target = items.find((i) => i.id === subTarget) ?? items[items.length - 1] ?? null;
  const subActive = subMode && target !== null;

  function focusSearch() {
    searchRef.current?.focus();
  }

  function startSubstitution(itemId: string | null) {
    setSubMode(true);
    setSubTarget(itemId);
    requestAnimationFrame(focusSearch);
  }

  function cancelSubstitution() {
    setSubMode(false);
    setSubTarget(null);
    setSearchKey((k) => k + 1);
    requestAnimationFrame(() => subButtonRef.current?.focus());
  }

  function pick(food: Food) {
    rememberFoods([food]);
    if (subActive && target) {
      const principal = resolved.find((r) => r.id === target.id);
      const kcal = principal && !principal.invalid ? principal.nutrients.kcal : null;
      const sub = createSubstitution(food, kcal);
      edit((p) => addSubstitution(p, { mealId: meal.id, optionId, itemId: target.id }, sub));
      setFocusId(sub.id);
      // Uma substituição por vez: o próximo alimento volta a entrar como item ("Adicionar substituição" religa).
      setSubMode(false);
    } else {
      const item = createItem(food);
      edit((p) => addItem(p, meal.id, optionId, item));
      setFocusId(item.id);
    }
  }

  function setNotes(value: string) {
    edit((p) =>
      mapMeal(p, meal.id, (m) => (optionId ? mapOption(m, optionId, (o) => ({ ...o, notes: value })) : { ...m, notes: value })),
    );
  }

  function itemMenu(item: PlanItem, index: number): MenuItem[] {
    return [
      {
        label: "Adicionar substituição",
        icon: Repeat2,
        onSelect: () => startSubstitution(item.id),
      },
      { label: "Mover para cima (Alt+↑)", icon: ArrowUp, disabled: index === 0, onSelect: () => edit((p) => moveItem(p, meal.id, item.id, -1, optionId)) },
      {
        label: "Mover para baixo (Alt+↓)",
        icon: ArrowDown,
        disabled: index === items.length - 1,
        onSelect: () => edit((p) => moveItem(p, meal.id, item.id, 1, optionId)),
      },
      { label: "Duplicar (Ctrl+D)", icon: Copy, onSelect: () => edit((p) => duplicateItem(p, meal.id, item.id, optionId)) },
      {
        label: "Remover",
        icon: Trash2,
        tone: "danger",
        onSelect: () => {
          remove((p) => removeItem(p, meal.id, optionId, item.id), "Item removido.");
          if (target?.id === item.id) setSubMode(false);
          requestAnimationFrame(focusSearch);
        },
      },
    ];
  }

  function shortcut(item: PlanItem) {
    return (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        edit((p) => moveItem(p, meal.id, item.id, e.key === "ArrowUp" ? -1 : 1, optionId));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        edit((p) => duplicateItem(p, meal.id, item.id, optionId));
      }
    };
  }

  return (
    <div className="flex flex-col">
      {items.length > 0 && <ItemHeader />}
      {items.map((item, index) => {
        const r = resolved.find((x) => x.id === item.id);
        if (!r) return null;
        const path: RowPath = { mealId: meal.id, optionId, itemId: item.id };
        const principalKcal = r.invalid ? null : r.nutrients.kcal;
        const showAll = expanded.includes(item.id);
        const subs = showAll ? item.substitutions : item.substitutions.slice(0, VISIBLE_SUBS);
        const hidden = item.substitutions.length - subs.length;
        return (
          <div key={item.id} className="flex flex-col">
            <ItemRow
              resolved={r}
              row={item}
              path={path}
              menu={itemMenu(item, index)}
              autoFocus={focusId === item.id}
              onQtyEnter={focusSearch}
              onShortcut={readOnly ? undefined : shortcut(item)}
            />
            {subs.map((s) => {
              const rs = r.substitutions.find((x) => x.id === s.id);
              if (!rs) return null;
              const subPath = { ...path, subId: s.id };
              return (
                <SubRow
                  key={s.id}
                  resolved={rs}
                  row={s}
                  path={subPath}
                  principalKcal={principalKcal}
                  autoFocus={focusId === s.id}
                  onQtyEnter={focusSearch}
                  menu={[
                    { label: "Tornar principal", icon: Star, onSelect: () => edit((p) => promoteSubstitution(p, subPath)) },
                    {
                      label: "Remover",
                      icon: Trash2,
                      tone: "danger",
                      onSelect: () => {
                        remove((p) => removeSubstitution(p, subPath), "Substituição removida.");
                        requestAnimationFrame(focusSearch);
                      },
                    },
                  ]}
                />
              );
            })}
            {hidden > 0 && (
              <button
                type="button"
                onClick={() => setExpanded((list) => [...list, item.id])}
                className="flex h-10 items-center bg-neutral-25 pr-4 pl-12 text-left type-body-sm font-medium text-primary hover:underline sm:pr-6 sm:pl-14"
              >
                +{hidden} {hidden === 1 ? "substituição" : "substituições"}
              </button>
            )}
            {!readOnly && item.substitutions.length >= 4 && (
              <p className="bg-neutral-25 pr-4 pb-2 pl-12 type-caption text-text-tertiary sm:pr-6 sm:pl-14">
                Muitas alternativas? Considere uma opção de refeição.
              </p>
            )}
          </div>
        );
      })}
      {items.length === 0 && <p className="border-t border-border px-4 py-4 type-body-sm text-text-tertiary sm:px-6">{emptyText}</p>}

      {readOnly ? (
        notes && (
          <p className="mx-4 my-4 flex gap-2 rounded-sm bg-surface-muted px-4 py-2 type-body-sm text-text-secondary sm:mx-6">
            <MessageSquareText aria-hidden="true" className="mt-1 size-4 shrink-0" />
            <span className="min-w-0 break-words whitespace-pre-line">{notes}</span>
          </p>
        )
      ) : (
        <>
          {notes || showNotes ? (
            <div className="border-t border-border px-4 py-4 sm:px-6">
              <Field label={optionId ? "Orientação desta opção" : "Orientação da refeição"} hint="O paciente vê este texto.">
                <Textarea rows={2} value={notes} autoFocus={showNotes && !notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </div>
          ) : null}
          <div className="flex flex-col gap-2 border-t border-border px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:px-6">
            {/* Acima da busca: embaixo ou ao lado, a lista de resultados cobriria o "Cancelar" em telas estreitas. */}
            {subActive && (
              <div className="flex w-full items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-2 type-body-sm text-text-secondary sm:max-w-96">
                  <span className="shrink-0">Substituir:</span>
                  <select
                    value={target?.id ?? ""}
                    onChange={(e) => setSubTarget(e.target.value)}
                    className="h-12 w-full min-w-0 truncate rounded-sm border border-border-strong bg-surface px-2 type-body-sm text-text focus:border-primary sm:h-10"
                  >
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {resolved.find((r) => r.id === i.id)?.name ?? "Item"}
                      </option>
                    ))}
                  </select>
                </label>
                <Button aria-label="Cancelar substituição" onClick={cancelSubstitution}>
                  <X aria-hidden="true" className="size-4" />
                  Cancelar
                </Button>
              </div>
            )}
            <FoodCombobox
              key={searchKey}
              recent={recent}
              inputRef={searchRef}
              label={subActive && target ? `Buscar substituição para ${resolved.find((r) => r.id === target.id)?.name ?? "o item"}` : `Adicionar alimento em ${listName}`}
              placeholder={subActive ? "Buscar alimento para substituir" : "Adicionar alimento (ex.: tapioca)"}
              onPick={pick}
              onEscape={subActive ? cancelSubstitution : undefined}
            />
            {(!subActive || (!notes && !showNotes)) && (
              <div className="flex flex-wrap gap-2">
                {!subActive && (
                  <Button ref={subButtonRef} variant="ghost" disabled={items.length === 0} onClick={() => startSubstitution(null)}>
                    <Repeat2 aria-hidden="true" className="size-4" />
                    Substituição
                  </Button>
                )}
                {!notes && !showNotes && (
                  <Button variant="ghost" onClick={() => setShowNotes(true)}>
                    <Plus aria-hidden="true" className="size-4" />
                    Adicionar orientação
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
