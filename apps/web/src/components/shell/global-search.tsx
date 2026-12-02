"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useGlobalSearch } from "@/lib/api/follow-up";
import { cn } from "@/lib/cn";
import { fmtKcal } from "@/lib/format";
import { useDebounced } from "@/lib/use-debounced";
import { Avatar, avatarTone } from "../ui/avatar";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

type Result = { id: string; href: string; label: string; detail: string; kind: "paciente" | "alimento" };

type Status = "ok" | "buscando" | "erro";

/**
 * Resultados da busca no servidor, 250 ms depois da última tecla. `stale`: os resultados na tela
 * ainda são do texto anterior (o Enter espera os novos).
 */
function useResults(query: string): { results: Result[]; status: Status; stale: boolean } {
  const debounced = useDebounced(query.trim(), 250);
  const search = useGlobalSearch(debounced);
  const stale = search.isPlaceholderData || debounced !== query.trim();
  if (!query.trim()) return { results: [], status: "ok", stale: false };
  if (!search.data) return { results: [], status: search.isError ? "erro" : "buscando", stale };
  const patients = search.data.patients.map<Result>((p) => ({
    id: `p-${p.id}`,
    href: `/pacientes/${p.id}`,
    label: p.name,
    detail: p.active ? p.objective || "Paciente" : "Inativo",
    kind: "paciente",
  }));
  const foods = search.data.foods.map<Result>((f) => ({
    id: `f-${f.id}`,
    href: `/alimentos/${f.id}`,
    label: f.name,
    detail: `${f.source === "taco" ? "TACO" : "Próprio"} · ${fmtKcal(f.kcal)} em 100 g`,
    kind: "alimento",
  }));
  return { results: [...patients, ...foods], status: "ok", stale };
}

function ResultList({
  results,
  status,
  activeIndex,
  listId,
  onPick,
}: {
  results: Result[];
  status: Status;
  activeIndex: number;
  listId: string;
  onPick: (r: Result) => void;
}) {
  if (status === "buscando") return <p className="px-4 py-4 type-body-sm text-text-secondary">Buscando…</p>;
  if (status === "erro") return <p className="px-4 py-4 type-body-sm text-text-secondary">Não foi possível buscar. Tente de novo.</p>;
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
  const { results, status, stale } = useResults(query);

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
            } else if (e.key === "Enter" && results[active] && !stale) {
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
          <ResultList results={results} status={status} activeIndex={active} listId={listId} onPick={pick} />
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
