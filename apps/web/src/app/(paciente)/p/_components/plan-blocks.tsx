import { useId } from "react";
import { MacroLabel } from "@/components/domain/macro-label";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { fmtGrams, fmtKcal } from "@/lib/format";
import type { NutrientSum } from "@/lib/nutrition";

/** Estado sem plano publicado (Hoje, Plano completo e Progresso). */
export function NoPlanState({ nutritionistFirstName }: { nutritionistFirstName: string }) {
  return (
    <EmptyState
      title="Seu plano ainda está sendo preparado"
      description={`Quando ${nutritionistFirstName} publicar, ele aparece aqui.`}
    />
  );
}

/** Orientações gerais do plano, como recado do nutricionista. */
export function NutritionistNote({ nutritionistName, firstName, text }: { nutritionistName: string; firstName: string; text: string }) {
  const titleId = useId();
  if (!text.trim()) return null;
  return (
    <section aria-labelledby={titleId} className="rounded-md border border-peach-200 bg-accent-subtle p-4 sm:p-6">
      <div className="flex items-start gap-4">
        <Avatar name={nutritionistName} tone="green" />
        <div className="flex min-w-0 flex-col gap-2">
          <h2 id={titleId} className="type-h4">
            Recado de {firstName}
          </h2>
          <p className="type-body-lg break-words whitespace-pre-line text-text">{text}</p>
        </div>
      </div>
    </section>
  );
}

const MACROS = [
  { key: "proteinG", label: "Proteína" },
  { key: "carbsG", label: "Carboidrato" },
  { key: "fatG", label: "Gordura" },
] as const;

/** Estimativa do dia: kcal e os três macros, em linguagem simples. */
export function PlanEstimate({ title, sum }: { title: string; sum: NutrientSum }) {
  const titleId = useId();
  const partial = (["kcal", "proteinG", "carbsG", "fatG"] as const).some((k) => sum.missing[k].length > 0);
  return (
    <Card aria-labelledby={titleId}>
      <div className="flex flex-col gap-2">
        <h2 id={titleId} className="type-body-sm font-medium text-text">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="mr-2 font-semibold text-text">{fmtKcal(sum.totals.kcal)}</span>
          {MACROS.map((m) => (
            <MacroLabel key={m.key} macro={m.key} size="md">
              {m.label} {fmtGrams(sum.totals[m.key], 0)}
            </MacroLabel>
          ))}
        </div>
        <p className="type-caption text-text-tertiary">
          Valores aproximados, calculados a partir do seu plano.
          {partial && " Alguns alimentos estão sem informação completa, então o valor real pode ser um pouco maior."}
        </p>
      </div>
    </Card>
  );
}
