import { MacroLabel } from "@/components/domain/macro-label";
import { cn } from "@/lib/cn";
import { fmtPercent } from "@/lib/format";
import type { GoalValues } from "@/lib/mock/types";
import { MACRO_KEYS, fromGrams } from "@nutrindo/core";
import { fmtMacro } from "../_lib/energy";

/** Proteína, carboidrato e gordura da meta: gramas, % das kcal (a salva, com 1 casa, como no editor) e, com peso, g/kg. */
export function GoalMacroList({ goal, weightKg = null, className }: { goal: GoalValues; weightKg?: number | null; className?: string }) {
  return (
    <ul className={cn("flex flex-col gap-2 type-body-sm", className)}>
      {MACRO_KEYS.map((key) => {
        const g = goal[key];
        const saved = goal.macroPct?.[key];
        return (
          <li key={key} className="flex flex-wrap items-center gap-x-2">
            <span className="flex-1">
              <MacroLabel macro={key} size="md" />
            </span>
            {g == null ? (
              <span className="text-text-tertiary">Não definido</span>
            ) : (
              <>
                <span className="font-medium tabular-nums">{fmtMacro(g, "g")}</span>
                <span className="w-14 text-right tabular-nums text-text-tertiary">
                  {saved != null ? fmtPercent(saved, Number.isInteger(saved) ? 0 : 1) : fmtMacro(fromGrams(g, "pct", key, goal.kcal, null), "pct")}
                </span>
                {weightKg != null && (
                  <span className="w-20 text-right tabular-nums text-text-tertiary">{fmtMacro(fromGrams(g, "gkg", key, null, weightKg), "gkg")}</span>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
