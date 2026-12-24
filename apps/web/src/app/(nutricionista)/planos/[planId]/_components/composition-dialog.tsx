"use client";

import { MacroLabel } from "@/components/domain/macro-label";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { fmtGrams, fmtNutrient } from "@/lib/format";
import type { NutrientKey, ResolvedPlan } from "@nutrindo/core";

const COLS: { key: NutrientKey; label: string; decimals: number }[] = [
  { key: "kcal", label: "kcal", decimals: 0 },
  { key: "proteinG", label: "Prot. g", decimals: 1 },
  { key: "carbsG", label: "Carb. g", decimals: 1 },
  { key: "fatG", label: "Gord. g", decimals: 1 },
  { key: "fiberG", label: "Fibra g", decimals: 1 },
];

const TH = "px-2 py-2 text-left type-caption font-medium text-text-secondary";
const TD = "px-2 py-2 type-body-sm tabular-nums";

/** "Composição dos totais": cada item que soma, com "—" para dado ausente. */
export function CompositionDialog({ open, onClose, resolved, dietName }: { open: boolean; onClose: () => void; resolved: ResolvedPlan; dietName: string | null }) {
  const { totals, missing } = resolved.totals;
  const rows = resolved.meals.flatMap((m) => m.items.map((i) => ({ meal: m.meal.name, item: i })));
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={dietName ? `Composição dos totais · ${dietName}` : "Composição dos totais"}
      description="Só a Opção 1 de cada refeição entra na soma. Substituições e demais opções ficam de fora."
      footer={<Button onClick={onClose}>Fechar</Button>}
    >
      {rows.length === 0 ? (
        <p className="type-body-sm text-text-secondary">Nenhum alimento no plano ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse">
            <thead className="bg-surface-muted">
              <tr>
                <th scope="col" className={TH}>
                  Refeição
                </th>
                <th scope="col" className={TH}>
                  Alimento
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Gramas
                </th>
                {COLS.map((c) => (
                  <th key={c.key} scope="col" className={cn(TH, "text-right")}>
                    {c.key === "proteinG" || c.key === "carbsG" || c.key === "fatG" ? <MacroLabel macro={c.key}>{c.label}</MacroLabel> : c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ meal, item }) => (
                <tr key={item.id} className="border-t border-border">
                  <td className={cn(TD, "text-text-secondary")}>{meal}</td>
                  <td className={cn(TD, "max-w-56 text-text")}>
                    <span className="block truncate" title={item.name}>
                      {item.name}
                    </span>
                    {item.invalid && <span className="type-caption text-warning-text">quantidade inválida, fora do total</span>}
                  </td>
                  <td className={cn(TD, "text-right")}>{item.invalid ? "—" : fmtGrams(item.grams)}</td>
                  {COLS.map((c) => (
                    <td key={c.key} className={cn(TD, "text-right")}>
                      {item.invalid ? "—" : fmtNutrient(item.nutrients[c.key], c.decimals)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border-strong">
                <th scope="row" colSpan={3} className={cn(TD, "text-left font-semibold text-text")}>
                  Total do dia
                </th>
                {COLS.map((c) => (
                  <td key={c.key} className={cn(TD, "text-right font-semibold")}>
                    {fmtNutrient(totals[c.key], c.decimals)}
                    {missing[c.key].length > 0 && (
                      <span className="block type-caption font-normal text-warning-text" title={missing[c.key].join(", ")}>
                        parcial
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Dialog>
  );
}
