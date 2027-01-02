"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useId, useState, type Ref } from "react";
import { cn } from "@/lib/cn";
import { FOOD_SEARCH_LIMIT, useFoodSearch } from "@/lib/api/foods";
import { fmtNumber, fmtQuantity } from "@/lib/format";
import { useDebounced } from "@/lib/use-debounced";
import type { Food } from "@nutrindo/core";

type Props = {
  /** Alimentos mostrados com a busca vazia ("Usados recentemente"). */
  recent: Food[];
  label: string;
  placeholder: string;
  onPick: (food: Food) => void;
  /** Esc com a lista já fechada (o primeiro Esc só fecha a lista). */
  onEscape?: () => void;
  inputRef?: Ref<HTMLInputElement>;
};

function firstMeasureText(food: Food): string | null {
  const m = food.measures.find((x) => x.reviewed) ?? food.measures[0];
  return m ? `1 ${m.label} = ${fmtQuantity(m.grams)} g` : null;
}

/** Busca de alimento com lista navegável por teclado (setas, Enter, Esc). */
export function FoodCombobox({ recent, label, placeholder, onPick, onEscape, inputRef }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();

  const trimmed = query.trim();
  const debounced = useDebounced(trimmed);
  const search = useFoodSearch(debounced);
  // Busca no servidor a partir de 2 letras; enquanto digita, mostra o último resultado.
  const tooShort = trimmed.length < 2;
  const searching = !tooShort && (debounced !== trimmed || search.isFetching);
  const results = !trimmed ? recent : tooShort ? [] : (search.data ?? []);
  const showList = open && (results.length > 0 || trimmed !== "");
  const activeIndex = Math.min(active, Math.max(0, results.length - 1));

  function pick(food: Food) {
    onPick(food);
    setQuery("");
    setActive(0);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      if (showList && results[activeIndex]) {
        e.preventDefault();
        pick(results[activeIndex]);
      }
    } else if (e.key === "Escape") {
      if (showList) {
        e.preventDefault();
        setOpen(false);
      } else if (onEscape) {
        e.preventDefault();
        onEscape();
      }
    }
  }

  return (
    // No cartão estreito, os controles ao lado descem de linha em vez de espremer a busca.
    <div className="relative min-w-0 flex-1 sm:min-w-64">
      <label className="sr-only" htmlFor={`${listId}-input`}>
        {label}
      </label>
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-text-tertiary" />
      <input
        ref={inputRef}
        id={`${listId}-input`}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && results[activeIndex] ? `${listId}-${results[activeIndex].id}` : undefined}
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="h-12 w-full min-w-0 rounded-sm border border-border-strong bg-surface pr-4 pl-10 type-body-sm text-text placeholder:text-text-tertiary focus:border-primary sm:h-10"
      />
      {showList && (
        // Pelo menos 360px (pode passar da largura do campo), sem sair da tela: os nomes da TACO são longos.
        <div className="absolute top-full left-0 z-30 mt-2 w-[max(100%,22.5rem)] max-w-[calc(100vw-2rem)] rounded-md border border-border bg-surface p-2 shadow-md">
          {!trimmed && <p className="px-2 pb-2 type-caption text-text-tertiary">Usados recentemente</p>}
          <ul id={listId} role="listbox" aria-label={label} className="flex flex-col">
            {results.map((food, i) => {
              const measure = firstMeasureText(food);
              return (
                <li
                  key={food.id}
                  id={`${listId}-${food.id}`}
                  role="option"
                  aria-selected={i === activeIndex}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(food)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-4 rounded-sm px-2 py-2",
                    i === activeIndex ? "bg-primary-subtle" : "hover:bg-surface-muted",
                  )}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="line-clamp-2 break-words type-body-sm font-medium text-text" title={food.name}>
                      {food.name}
                    </span>
                    <span className="type-caption text-text-tertiary">
                      {food.source === "taco" ? "TACO" : "Próprio"}
                      {measure && ` · ${measure}`}
                    </span>
                  </span>
                  <span className="shrink-0 type-caption tabular-nums text-text-secondary">
                    {food.per100g.kcal == null ? "—" : `${fmtNumber(Math.round(food.per100g.kcal))} kcal`}/100 g
                  </span>
                </li>
              );
            })}
          </ul>
          {!tooShort && !searching && results.length >= FOOD_SEARCH_LIMIT && (
            <p className="px-2 pt-2 type-caption text-text-tertiary">Mostrando os {FOOD_SEARCH_LIMIT} mais parecidos. Digite mais para refinar, como “arroz integral”.</p>
          )}
          {trimmed && results.length === 0 && (tooShort || searching || search.isError) && (
            <p className="px-2 py-2 type-body-sm text-text-secondary" aria-live="polite">
              {tooShort ? "Digite ao menos 2 letras" : searching ? "Buscando…" : "Não foi possível buscar. Tente de novo."}
            </p>
          )}
          {trimmed && results.length === 0 && !tooShort && !searching && !search.isError && (
            <div className="flex flex-col gap-2 px-2 py-2 type-body-sm">
              <p className="text-text-secondary">Nenhum alimento encontrado</p>
              <Link
                href={`/alimentos/novo?nome=${encodeURIComponent(trimmed)}`}
                target="_blank"
                rel="noopener"
                onMouseDown={(e) => e.preventDefault()}
                className="font-medium text-primary hover:underline"
              >
                Cadastrar alimento próprio (abre em nova aba)
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
