"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { matchesText } from "@nutrindo/core";
import { searchFoods } from "@/lib/mock/food-search";
import { fmtKcal } from "@/lib/format";
import { useDb } from "@/lib/mock/store";
import { Avatar, avatarTone } from "../ui/avatar";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

type Result = { id: string; href: string; label: string; detail: string; kind: "paciente" | "alimento" };

function useResults(query: string): Result[] {
  const db = useDb();
  if (!query.trim()) return [];
  const patients = db.patients
    .filter((p) => matchesText(p.name, query))
    .slice(0, 5)
    .map<Result>((p) => ({
      id: `p-${p.id}`,
      href: `/pacientes/${p.id}`,
      label: p.name,
      detail: p.active ? p.objective || "Paciente" : "Inativo",
      kind: "paciente",
    }));
  const foods = searchFoods(db.foods, query, { limit: 5 }).map<Result>((f) => ({
    id: `f-${f.id}`,
    href: `/alimentos/${f.id}`,
    label: f.name,
    detail: `${f.source === "taco" ? "TACO" : "Próprio"} · ${fmtKcal(f.per100g.kcal)} em 100 g`,
    kind: "alimento",
  }));
  return [...patients, ...foods];
}

function ResultList({
  results,
  activeIndex,
  listId,
  onPick,
}: {
  results: Result[];
  activeIndex: number;
  listId: string;
  onPick: (r: Result) => void;
}) {
  if (results.length === 0) return <p className="px-4 py-4 type-body-sm text-text-secondary">Nada encontrado.</p>;
  const groups: [string, Result[]][] = [
    ["Pacientes", results.filter((r) => r.kind === "paciente")],
    ["Alimentos", results.filter((r) => r.kind === "alimento")],
  ];
  return (
    <ul id={listId} role="listbox" aria-label="Resultados da busca" className="flex flex-col gap-2 p-2">
      {groups.map(([title, list]) =>
        list.length === 0 ? null : (
          <li key={title} role="presentation" className="flex flex-col">
            <p id={`${listId}-${title}`} className="px-2 py-2 type-overline text-text-tertiary">
              {title}
            </p>
            <ul role="group" aria-labelledby={`${listId}-${title}`} className="flex flex-col">
              {list.map((r) => {
                const index = results.indexOf(r);
                return (
                  <li
                    key={r.id}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onPick(r)}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-4 rounded-sm px-2 py-2",
                      index === activeIndex ? "bg-primary-subtle" : "hover:bg-surface-muted",
                    )}
                  >
                    {r.kind === "paciente" ? (
                      <Avatar name={r.label} size="sm" tone={avatarTone(r.id)} />
                    ) : (
                      <Badge tone="neutral">{r.detail.startsWith("TACO") ? "TACO" : "Próprio"}</Badge>
                    )}
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate type-body-sm font-medium" title={r.label}>
                        {r.label}
                      </span>
                      <span className="truncate type-caption text-text-tertiary">{r.detail}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        ),
      )}
    </ul>
  );
}

/** Campo de busca com lista de resultados navegável pelo teclado. */
function SearchBox({ autoFocus = false, onNavigate, inputRef }: { autoFocus?: boolean; onNavigate?: () => void; inputRef?: React.RefObject<HTMLInputElement | null> }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const results = useResults(query);

  useLayoutEffect(() => () => setOpen(false), []);

  function pick(r: Result) {
    setOpen(false);
    setQuery("");
    onNavigate?.();
    router.push(r.href);
  }

  return (
    <div className="relative w-full">
      <label className="flex h-12 items-center gap-2 rounded-sm border border-border-strong bg-surface px-4 focus-within:border-primary sm:h-10">
        <span className="sr-only">Buscar paciente ou alimento</span>
        <Search aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={open && query.trim() !== ""}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && results.length ? `${listId}-${active}` : undefined}
          autoFocus={autoFocus}
          placeholder="Buscar paciente ou alimento"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && results[active]) {
              e.preventDefault();
              pick(results[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className="min-w-0 flex-1 bg-transparent type-body text-text outline-none placeholder:text-text-tertiary"
        />
        <kbd className="hidden rounded-sm border border-border px-2 type-caption text-text-tertiary lg:inline">Ctrl K</kbd>
      </label>
      {open && query.trim() !== "" && (
        <div className="absolute top-full right-0 left-0 z-30 mt-2 max-h-[70dvh] overflow-y-auto rounded-md border border-border bg-surface shadow-md">
          <ResultList results={results} activeIndex={active} listId={listId} onPick={pick} />
        </div>
      )}
    </div>
  );
}

/** Busca global da barra superior (Ctrl K foca). Escondida no celular. */
export function GlobalSearch() {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="hidden w-full max-w-[400px] sm:block">
      <SearchBox inputRef={inputRef} />
    </div>
  );
}

/** Botão de busca do celular: abre a busca num diálogo. */
export function MobileSearchButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="icon" aria-label="Buscar" className="sm:hidden" onClick={() => setOpen(true)}>
        <Search aria-hidden="true" className="size-6" strokeWidth={1.5} />
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Buscar" placement="bottom">
        <SearchBox autoFocus onNavigate={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
