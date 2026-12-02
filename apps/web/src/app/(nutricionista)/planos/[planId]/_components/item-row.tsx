"use client";

import { Repeat2, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MacroLabel } from "@/components/domain/macro-label";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { fmtGrams, fmtNutrient, fmtQuantity } from "@/lib/format";
import { useRemoveMeasure } from "@/lib/api/foods";
import {
  committedQuantity,
  type Food,
  type HouseholdMeasure,
  mapRow,
  type ResolvedItem,
  type RowPath,
  type Substitution,
  withQuantity,
  withUnit,
} from "@nutrindo/core";
import { missingText, signed } from "../_lib/plan-view";
import { useBuilder } from "./builder-context";
import { UnitSelect } from "./unit-select";

/** Colunas da tabela de itens: estreito empilha; ≥ 576px tabela sem macros; ≥ 672px com macros. */
export const ROW_GRID =
  "@xl:grid @xl:grid-cols-[minmax(0,1fr)_184px_56px_40px] @2xl:grid-cols-[minmax(0,1fr)_184px_56px_56px_56px_56px_40px]";

/** Cabeçalho da tabela (só a partir de 576px de largura do card). */
export function ItemHeader() {
  return (
    <div
      aria-hidden="true"
      className={cn("hidden h-10 items-center gap-x-4 bg-surface-muted px-4 type-caption text-text-secondary sm:px-6", ROW_GRID)}
    >
      <span>Alimento</span>
      <span>Quantidade</span>
      <span className="text-right">kcal</span>
      {/* Colunas de 56px: a etiqueta leva só a abreviação; os valores são em gramas. */}
      <span className="hidden text-right @2xl:block">
        <MacroLabel macro="proteinG">Prot.</MacroLabel>
      </span>
      <span className="hidden text-right @2xl:block">
        <MacroLabel macro="carbsG">Carb.</MacroLabel>
      </span>
      <span className="hidden text-right @2xl:block">
        <MacroLabel macro="fatG">Gord.</MacroLabel>
      </span>
      <span />
    </div>
  );
}

function toInput(q: number): string {
  return q > 0 ? String(q).replace(".", ",") : "";
}

/** Texto da confirmação de "Excluir medida" (o uso nos outros rascunhos é contado no servidor). */
function deleteMeasureText(food: Food, measure: HouseholdMeasure): string {
  return `Excluir "${measure.label}" de ${food.name}? Nos rascunhos, os itens com esta medida passam a aparecer em gramas, mantendo os gramas atuais. Planos publicados não mudam.`;
}

/** Medida da tabela de referência vale para todas as nutricionistas: não é editada nem excluída aqui. */
export const isOwnMeasure = (m: HouseholdMeasure) => m.source !== "pof";

type QuantityProps = {
  row: Substitution;
  resolved: ResolvedItem;
  path: RowPath;
  label: string;
  autoFocus?: boolean;
  onEnter?: () => void;
};

/** Número + unidade (g ou medida caseira), com a conversão em gramas e o aviso "conferir". */
function QuantityControl({ row, resolved, path, label, autoFocus, onEnter }: QuantityProps) {
  const { readOnly, foods, edit, openMeasure, confirm, measureChange } = useBuilder();
  const toast = useToast();
  const removeMeasure = useRemoveMeasure();
  const food = foods.get(row.foodId);
  const [text, setText] = useState(() => toInput(row.quantity));
  const [prev, setPrev] = useState(row.quantity);
  const inputRef = useRef<HTMLInputElement>(null);

  // A quantidade mudou por fora (troca de unidade, desfazer): mostra o novo número.
  if (prev !== row.quantity) {
    setPrev(row.quantity);
    if (committedQuantity(text) !== row.quantity) setText(toInput(row.quantity));
  }

  useEffect(() => {
    if (!autoFocus) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [autoFocus]);

  const measure = resolved.measure;

  if (readOnly) {
    return (
      <span className="flex flex-col type-body-sm tabular-nums">
        {resolved.measureText ? (
          <>
            <span>{resolved.measureText}</span>
            <span className="type-caption text-text-tertiary">{fmtGrams(resolved.grams)}</span>
          </>
        ) : (
          <span>{fmtGrams(resolved.grams)}</span>
        )}
      </span>
    );
  }

  function askDelete(m: HouseholdMeasure) {
    if (!food) return;
    confirm({
      title: "Excluir medida",
      description: deleteMeasureText(food, m),
      confirmLabel: "Excluir medida",
      onConfirm: () => {
        void measureChange(() => removeMeasure.mutateAsync({ id: m.id })).then(
          (ok) => ok && toast("Medida excluída.", "info"),
          () => toast("Não foi possível excluir a medida. Tente de novo.", "info"),
        );
      },
    });
  }

  const errorId = `${row.id}-qty-error`;
  return (
    <div className="flex min-w-0 flex-col">
      <div className="relative flex min-w-0 items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          aria-label={`Quantidade de ${label}`}
          aria-invalid={resolved.invalid || undefined}
          aria-describedby={resolved.invalid ? errorId : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const q = committedQuantity(e.target.value);
            edit((p) => mapRow(p, path, (r) => withQuantity(r, food, q)));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
          className="h-12 w-16 shrink-0 rounded-sm border border-border-strong bg-surface px-2 text-right type-body-sm tabular-nums text-text focus:border-primary aria-[invalid=true]:border-danger sm:h-10"
        />
        <UnitSelect
          className="min-w-0 flex-1"
          name={label}
          measures={food?.measures ?? []}
          value={row.measureId}
          title={measure ? `${measure.label} (${fmtQuantity(measure.grams)} g)` : undefined}
          onSelect={(id) => edit((p) => mapRow(p, path, (r) => withUnit(r, food, id)))}
          onNew={food ? () => openMeasure({ foodId: row.foodId, path }) : undefined}
          canManage={isOwnMeasure}
          onEdit={(m) => openMeasure({ foodId: row.foodId, measureId: m.id, editing: true, path })}
          onDelete={askDelete}
        />
      </div>
      {measure &&
        (measure.reviewed ? (
          <span className="type-caption tabular-nums text-text-tertiary">= {fmtGrams(resolved.grams)}</span>
        ) : !isOwnMeasure(measure) ? (
          <span className="type-caption tabular-nums text-warning-text" title="Conversão da tabela de referência, ainda não conferida">
            ≈ {fmtGrams(resolved.grams)}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => openMeasure({ foodId: row.foodId, measureId: measure.id, path })}
            className="self-start type-caption tabular-nums text-warning-text underline-offset-2 hover:underline"
          >
            ≈ {fmtGrams(resolved.grams)} · conferir
          </button>
        ))}
      {resolved.invalid && (
        <span id={errorId} className="type-caption text-danger">
          Informe uma quantidade entre 0,1 e 5.000 g
        </span>
      )}
    </div>
  );
}

type NumProps = {
  value: number | null;
  /** Para o leitor de tela, que não vê o cabeçalho da tabela: "kcal", "g de proteína". */
  unit: string;
  decimals?: number;
  className?: string;
  muted?: boolean;
};

function Num({ value, unit, decimals = 1, className, muted }: NumProps) {
  const text = fmtNutrient(value, decimals);
  return (
    <span className={cn("text-right type-body-sm tabular-nums", muted ? "text-text-tertiary" : "text-text", className)}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{value == null ? `${unit}: sem dado` : `${text} ${unit}`}</span>
    </span>
  );
}

type RowProps = {
  resolved: ResolvedItem;
  row: Substitution;
  path: RowPath;
  menu: MenuItem[];
  autoFocus?: boolean;
  onQtyEnter?: () => void;
  onShortcut?: (e: KeyboardEvent<HTMLDivElement>) => void;
};

function MissingNote({ resolved }: { resolved: ResolvedItem }) {
  if (!resolved.found) return <span className="type-caption text-warning-text">sem dados (alimento removido)</span>;
  if (resolved.missing.length === 0) return null;
  return (
    <span className="flex items-center gap-2 type-caption text-warning-text">
      <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
      {missingText(resolved.missing)}
    </span>
  );
}

function Cells({ resolved, row, path, menu, autoFocus, onQtyEnter, muted, name, extraKcal }: RowProps & { muted?: boolean; name: ReactNode; extraKcal?: ReactNode }) {
  const { readOnly } = useBuilder();
  const n = resolved.invalid ? null : resolved.nutrients;
  return (
    <>
      <div className="flex min-w-0 flex-1 basis-0 flex-col">{name}</div>
      <div className="order-last basis-full @xl:order-none @xl:basis-auto">
        <QuantityControl row={row} resolved={resolved} path={path} label={resolved.name} autoFocus={autoFocus} onEnter={onQtyEnter} />
      </div>
      <div className="flex w-14 flex-col items-end">
        <Num value={n?.kcal ?? null} unit="kcal" decimals={0} muted={muted} />
        {extraKcal}
      </div>
      <Num value={n?.proteinG ?? null} unit="g de proteína" muted={muted} className="hidden @2xl:block" />
      <Num value={n?.carbsG ?? null} unit="g de carboidrato" muted={muted} className="hidden @2xl:block" />
      <Num value={n?.fatG ?? null} unit="g de gordura" muted={muted} className="hidden @2xl:block" />
      <div className="flex w-10 justify-end">{!readOnly && menu.length > 0 && <Menu label={`Opções de ${resolved.name}`} items={menu} size="sm" />}</div>
    </>
  );
}

const ROW_BASE = "flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-2 sm:px-6 @xl:min-h-14";

/** Linha de um alimento que soma. */
export function ItemRow(props: RowProps) {
  const { resolved } = props;
  return (
    <div className={cn(ROW_BASE, ROW_GRID)} onKeyDown={props.onShortcut}>
      <Cells
        {...props}
        name={
          <>
            <span className="truncate type-body-sm font-medium text-text" title={resolved.name}>
              {resolved.name}
            </span>
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="type-caption text-text-tertiary">{resolved.source === "proprio" ? "Próprio" : resolved.source === "taco" ? "TACO" : "—"}</span>
              <MissingNote resolved={resolved} />
            </span>
          </>
        }
      />
    </div>
  );
}

/** Linha de substituição: alternativa fora da soma, com a diferença de kcal para o principal. */
export function SubRow(props: RowProps & { principalKcal: number | null }) {
  const { resolved, principalKcal } = props;
  const kcal = resolved.invalid ? null : resolved.nutrients.kcal;
  let diff: ReactNode = null;
  if (kcal != null && principalKcal != null && principalKcal > 0) {
    const d = kcal - principalKcal;
    const far = Math.abs(d / principalKcal) > 0.15;
    diff = <span className={cn("type-caption tabular-nums", far ? "text-warning-text" : "text-text-tertiary")}>{signed(d, "kcal")}</span>;
  }
  return (
    <div className={cn(ROW_BASE, ROW_GRID, "bg-neutral-25 text-text-secondary")}>
      <Cells
        {...props}
        muted
        extraKcal={diff}
        name={
          <span className="flex min-w-0 items-start gap-2 pl-2">
            <Repeat2 aria-hidden="true" className="mt-1 size-4 shrink-0 text-text-tertiary" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate type-body-sm" title={resolved.name}>
                ou {resolved.name}
              </span>
              <span className="flex flex-wrap items-center gap-x-2">
                <span className="type-caption text-text-tertiary">Substituição · fora da soma</span>
                <MissingNote resolved={resolved} />
              </span>
            </span>
          </span>
        }
      />
    </div>
  );
}
