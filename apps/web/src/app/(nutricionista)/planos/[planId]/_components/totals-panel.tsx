"use client";

import { TriangleAlert } from "lucide-react";
import { useId } from "react";
import { MacroLabel } from "@/components/domain/macro-label";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Meter } from "@/components/ui/meter";
import { cn } from "@/lib/cn";
import { fmtDateFull, fmtKcal, fmtNumber } from "@/lib/format";
import type { NutrientKey, NutrientSum, PlanGoal, ResolvedPlan } from "@nutrindo/core";
import { GOAL_TOLERANCE, NUTRIENT_LABELS, compareToGoal } from "@nutrindo/core";
import { invalidNames, partialText, signed } from "../_lib/plan-view";

const MAIN_KEYS: NutrientKey[] = ["kcal", "proteinG", "carbsG", "fatG"];

const COLORS: Record<NutrientKey, string> = {
  kcal: "bg-primary",
  proteinG: "bg-protein",
  carbsG: "bg-carbs",
  fatG: "bg-fat",
  fiberG: "bg-fiber",
};

function goalOf(goal: PlanGoal | null, key: NutrientKey): number | null {
  if (!goal) return null;
  return key === "kcal" ? goal.kcal : goal[key];
}

function PartialBadge() {
  return (
    <Badge tone="warning" icon={TriangleAlert}>
      parcial
    </Badge>
  );
}

function NutrientRow({ k, value, goal, partial }: { k: NutrientKey; value: number; goal: number | null; partial: boolean }) {
  const isKcal = k === "kcal";
  const unit = isKcal ? "kcal" : "g";
  const decimals = isKcal ? 0 : 1;
  const fmt = (n: number) => fmtNumber(isKcal ? Math.round(n) : n, decimals);
  const max = goal ? Math.max(goal * 1.2, value) : Math.max(value * 1.2, 1);
  const cmp = goal ? compareToGoal(value, goal) : null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 type-body-sm font-medium text-text">
          {k === "proteinG" || k === "carbsG" || k === "fatG" ? <MacroLabel macro={k} size="md" /> : NUTRIENT_LABELS[k]}
          {partial && <PartialBadge />}
        </span>
        <span className="type-body-sm tabular-nums">
          <span className="font-medium text-text">{fmt(value)}</span>{" "}
          <span className="text-text-tertiary">{goal ? `/ ${fmt(goal)} ${unit}` : unit}</span>
        </span>
      </div>
      <Meter
        value={value}
        max={max}
        goal={goal}
        colorClass={COLORS[k]}
        label={goal ? `${NUTRIENT_LABELS[k]}: ${fmt(value)} de ${fmt(goal)} ${unit}` : `${NUTRIENT_LABELS[k]}: ${fmt(value)} ${unit}`}
      />
      {cmp &&
        (cmp.status === "na-faixa" ? (
          <span className="type-caption tabular-nums text-success">
            {signed(cmp.diff, unit, decimals)}
            {isKcal && ` · dentro da faixa de ±${fmtNumber(GOAL_TOLERANCE * 100)}%`}
          </span>
        ) : (
          <span className="type-caption tabular-nums text-warning-text">
            {signed(cmp.diff, unit, decimals)} · {fmtNumber(Math.abs(cmp.pct))}% {cmp.status === "abaixo" ? "abaixo" : "acima"} da meta
          </span>
        ))}
    </div>
  );
}

type Props = {
  resolved: ResolvedPlan;
  goal: PlanGoal | null;
  /** Nome da dieta aberta e média da semana; null no plano de uma dieta só. */
  dietName: string | null;
  average: NutrientSum | null;
  readOnly: boolean;
  onGoal: () => void;
  onComposition: () => void;
  /** Dentro do diálogo de totais (celular e tablet): sem moldura e sem título próprio. */
  embedded?: boolean;
};

/** Título do painel e do diálogo de totais. */
export function totalsTitle(dietName: string | null): string {
  return dietName ? `Totais do dia · ${dietName}` : "Totais do dia";
}

/** Painel "Totais do dia": energia e macros contra a meta, fibra, itens sem dado e kcal por refeição. */
export function TotalsPanel({ resolved, goal, dietName, average, readOnly, onGoal, onComposition, embedded = false }: Props) {
  const titleId = useId();
  const title = totalsTitle(dietName);
  const { totals, missing } = resolved.totals;
  const invalid = invalidNames(resolved);
  const partialMain = MAIN_KEYS.some((k) => missing[k].length > 0);
  const compared = MAIN_KEYS.filter((k) => goalOf(goal, k) != null);
  const outOfRange = compared.filter((k) => compareToGoal(totals[k], goalOf(goal, k) as number).status !== "na-faixa");
  const overall = partialMain ? "parcial" : goal ? (outOfRange.length === 0 ? "na-faixa" : "fora") : null;
  // Diz o que está fora: "Gordura fora da faixa" ou "2 fora da faixa".
  const outLabel = outOfRange.length === 1 ? `${NUTRIENT_LABELS[outOfRange[0]]} fora da faixa` : `${outOfRange.length} fora da faixa`;
  const fiberGoal = goalOf(goal, "fiberG");

  return (
    <aside
      aria-labelledby={embedded ? undefined : titleId}
      aria-label={embedded ? title : undefined}
      className={cn("flex min-w-0 flex-col gap-4", !embedded && "rounded-md border border-border bg-surface p-4 sm:p-6")}
    >
      {(!embedded || overall !== null) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {!embedded && (
            <h2 id={titleId} className="type-h4">
              {title}
            </h2>
          )}
          {overall === "parcial" && (
            <Badge tone="warning" icon={TriangleAlert}>
              Parcial
            </Badge>
          )}
          {overall === "na-faixa" && <Badge tone="success">Na faixa</Badge>}
          {overall === "fora" && (
            <Badge tone="warning" title={outOfRange.map((k) => NUTRIENT_LABELS[k]).join(", ")}>
              {outLabel}
            </Badge>
          )}
        </div>
      )}

      {!goal && (
        <p className="type-body-sm text-text-secondary">
          Defina a meta do plano para comparar.{" "}
          {!readOnly && (
            <button type="button" onClick={onGoal} className="font-medium text-primary hover:underline">
              Definir meta
            </button>
          )}
        </p>
      )}

      {/* Na página, abaixo de 1024px, o bloco "Total do dia" logo acima já mostra estes números. */}
      <div className={cn("flex-col gap-4", embedded ? "flex" : "hidden lg:flex")}>
        <NutrientRow k="kcal" value={totals.kcal} goal={goalOf(goal, "kcal")} partial={missing.kcal.length > 0} />
        <hr className="border-border" />
        {(["proteinG", "carbsG", "fatG"] as const).map((k) => (
          <NutrientRow key={k} k={k} value={totals[k]} goal={goalOf(goal, k)} partial={missing[k].length > 0} />
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 type-body-sm">
        <span className="flex items-center gap-2 font-medium text-text">
          <span aria-hidden="true" className="size-2 rounded-full bg-fiber" />
          Fibra
        </span>
        <span className="flex items-center gap-2 tabular-nums">
          <span className="font-medium text-text">{fmtNumber(totals.fiberG, 1)} g</span>
          {fiberGoal != null && <span className="text-text-tertiary">/ {fmtNumber(fiberGoal, 1)} g</span>}
          {missing.fiberG.length > 0 && <PartialBadge />}
        </span>
      </div>

      {invalid.length > 0 && (
        <Alert tone="warning">Quantidade inválida em {invalid.join(", ")}: fica fora do total até ser corrigida.</Alert>
      )}
      {(["kcal", "proteinG", "carbsG", "fatG", "fiberG"] as const).map((k) => {
        const names = missing[k].filter((n) => !invalid.includes(n));
        return names.length > 0 ? (
          <Alert key={k} tone="warning">
            {partialText(k, names)}
          </Alert>
        ) : null;
      })}

      <hr className="border-border" />
      <div className="flex flex-col gap-2">
        <h3 className="type-body-sm font-medium text-text">Por refeição</h3>
        {resolved.byMeal.length === 0 ? (
          <p className="type-body-sm text-text-tertiary">Nenhuma refeição ainda.</p>
        ) : (
          <ul className="flex flex-col gap-2 type-body-sm">
            {resolved.byMeal.map((m) => (
              <li key={m.mealId} className="flex items-center justify-between gap-4">
                <span className="min-w-0 truncate text-text-secondary" title={m.name}>
                  {m.name}
                </span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums">
                  {m.partial && <TriangleAlert aria-label="parcial" className="size-4 text-warning" />}
                  {fmtKcal(m.kcal)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {average && (
        <div className="flex flex-col gap-2 border-t border-border pt-4 type-body-sm">
          <h3 className="font-medium text-text">Média da semana</h3>
          <p className="tabular-nums text-text-secondary">
            {fmtKcal(average.totals.kcal)} · P {fmtNumber(average.totals.proteinG)} g · C {fmtNumber(average.totals.carbsG)} g · G{" "}
            {fmtNumber(average.totals.fatG)} g{MAIN_KEYS.some((k) => average.missing[k].length > 0) && " (parcial)"}
          </p>
          <p className="type-caption text-text-tertiary">Considera os dias com dieta.</p>
        </div>
      )}

      <div className="flex flex-col items-start gap-2 type-body-sm">
        <button type="button" onClick={onComposition} className="font-medium text-primary hover:underline">
          Ver de onde vem cada total
        </button>
        {goal && (
          <button type="button" onClick={onGoal} className="font-medium text-primary hover:underline">
            {readOnly ? "Ver meta do plano" : "Editar meta do plano"}
          </button>
        )}
        {goal && readOnly && <span className="type-caption text-text-tertiary">Meta de {fmtDateFull(goal.createdAt)}</span>}
      </div>

      <p className="type-caption text-text-tertiary">
        Valores estimados com base na TACO 4ª edição e nos alimentos próprios. Substituições e opções ficam fora da soma.
      </p>
    </aside>
  );
}
