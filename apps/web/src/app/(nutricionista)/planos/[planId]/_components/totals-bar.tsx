"use client";

import { ChevronUp, TriangleAlert } from "lucide-react";
import { MacroLabel } from "@/components/domain/macro-label";
import { fmtNumber } from "@/lib/format";
import type { PlanGoal, ResolvedPlan } from "@nutrindo/core";

/**
 * Resumo fixo dos totais abaixo de 1024px ("1.564 / 1.600 kcal · P 119 / 120 g"), acima da navegação inferior.
 * Fica no fim da página e gruda no rodapé da tela enquanto se rola; abre o painel completo.
 */
export function TotalsBar({ resolved, goal, dietName, onOpen }: { resolved: ResolvedPlan; goal: PlanGoal | null; dietName: string | null; onOpen: () => void }) {
  const { totals, missing } = resolved.totals;
  const kcal = fmtNumber(Math.round(totals.kcal));
  const protein = fmtNumber(Math.round(totals.proteinG));
  const energyText = goal ? `${kcal} / ${fmtNumber(Math.round(goal.kcal))} kcal` : `${kcal} kcal`;
  const proteinText = goal?.proteinG != null ? `${protein} / ${fmtNumber(Math.round(goal.proteinG))} g` : `${protein} g`;
  const partial = missing.kcal.length > 0 || missing.proteinG.length > 0;

  return (
    <div className="sticky bottom-24 z-10 lg:hidden sm:bottom-4 print:hidden">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="flex min-h-12 w-full items-center justify-between gap-4 rounded-md border border-border bg-surface px-4 py-2 text-left shadow-md"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 type-body-sm tabular-nums">
          {dietName && <span className="w-full truncate type-caption text-text-secondary">{dietName}</span>}
          <span className="font-medium text-text">{energyText}</span>
          <MacroLabel macro="proteinG" letter>
            {proteinText}
          </MacroLabel>
          {partial && (
            <span className="flex items-center gap-2 text-warning-text">
              <TriangleAlert aria-hidden="true" className="size-4" />
              parcial
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2 type-button text-primary">
          Totais
          <ChevronUp aria-hidden="true" className="size-4" />
        </span>
      </button>
    </div>
  );
}
