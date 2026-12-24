"use client";

import { TriangleAlert } from "lucide-react";
import { useId } from "react";
import { MacroLabel } from "@/components/domain/macro-label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import type { PlanGoal, ResolvedPlan } from "@nutrindo/core";
import { NUTRIENT_LABELS, compareToGoal } from "@nutrindo/core";
import { signed } from "../_lib/plan-view";

const ROWS = ["kcal", "proteinG", "carbsG", "fatG"] as const;

/** Bloco "Total do dia" no fim do plano: energia e macros da Opção 1 de cada refeição, ao lado da meta do plano. */
export function DayTotals({ resolved, goal, dietName }: { resolved: ResolvedPlan; goal: PlanGoal | null; dietName: string | null }) {
  const titleId = useId();
  const { totals, missing } = resolved.totals;

  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <h2 id={titleId} className="type-h4">
        {dietName ? `Total do dia · ${dietName}` : "Total do dia"}
      </h2>
      <table className="w-full type-body-sm tabular-nums">
        <thead>
          <tr className="border-b border-border text-text-tertiary">
            <th scope="col" className="pb-2 text-left font-medium">
              <span className="sr-only">Nutriente</span>
            </th>
            <th scope="col" className="pb-2 pl-4 text-right font-medium">
              Plano
            </th>
            {goal && (
              <th scope="col" className="pb-2 pl-4 text-right font-medium">
                Meta
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {ROWS.map((key) => {
            const isKcal = key === "kcal";
            const unit = isKcal ? "kcal" : "g";
            const decimals = isKcal ? 0 : 1;
            const fmt = (n: number) => `${fmtNumber(isKcal ? Math.round(n) : n, decimals)} ${unit}`;
            const value = totals[key];
            const target = goal ? (isKcal ? goal.kcal : goal[key]) : null;
            const cmp = target != null ? compareToGoal(value, target) : null;
            const names = missing[key];
            return (
              <tr key={key}>
                <th scope="row" className="py-2 text-left align-top font-medium text-text">
                  <span className="flex flex-wrap items-center gap-2">
                    {key === "kcal" ? NUTRIENT_LABELS[key] : <MacroLabel macro={key} size="md" />}
                    {names.length > 0 && (
                      <Badge tone="warning" icon={TriangleAlert} title={`Total incompleto: ${names.join(", ")}`}>
                        parcial
                      </Badge>
                    )}
                  </span>
                </th>
                <td className="py-2 pl-4 text-right align-top">
                  <span className="flex flex-col items-end">
                    <span className="font-medium text-text">{fmt(value)}</span>
                    {cmp && (
                      <span className={cn("type-caption", cmp.status === "na-faixa" ? "text-success" : "text-warning-text")}>
                        {signed(cmp.diff, unit, decimals)}
                      </span>
                    )}
                  </span>
                </td>
                {goal && <td className="py-2 pl-4 text-right align-top text-text-secondary">{target != null ? fmt(target) : "—"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!goal && <p className="type-body-sm text-text-tertiary">Plano sem meta: defina a meta para comparar.</p>}
    </section>
  );
}
