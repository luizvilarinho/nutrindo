"use client";

import { ArrowLeftRight, Clock, MessageSquareText } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { CheckInBadge } from "@/components/domain/checkin-badge";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/cn";
import { fmtGrams, fmtKcal } from "@/lib/format";
import type { CheckInStatus, ResolvedItem, ResolvedMeal, ResolvedPlanItem } from "@nutrindo/core";

/** Medida caseira primeiro, gramas depois: "1 xícara de macarrão (50 g)". */
function itemText(item: ResolvedItem): string {
  return item.measure ? `${item.friendlyText} (${fmtGrams(item.grams)})` : item.friendlyText;
}

function Substitutions({ subs }: { subs: ResolvedItem[] }) {
  const [open, setOpen] = useState(false);
  const hidden = open ? 0 : Math.max(0, subs.length - 2);
  const shown = hidden ? subs.slice(0, 2) : subs;
  return (
    <div className="flex items-start gap-2 type-body-sm text-text-secondary">
      <ArrowLeftRight aria-hidden="true" className="mt-1 size-4 shrink-0" />
      <p className="min-w-0 break-words">
        Pode trocar por {shown.map(itemText).join(" ou ")}
        {hidden > 0 && (
          <>
            {" "}
            <button type="button" onClick={() => setOpen(true)} className="type-button text-primary underline underline-offset-4">
              +{hidden} {hidden === 1 ? "alternativa" : "alternativas"}
            </button>
          </>
        )}
      </p>
    </div>
  );
}

function FoodItems({ items }: { items: ResolvedPlanItem[] }) {
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <li key={item.id} className="flex flex-col gap-2 border-t border-border py-2 first:border-t-0">
          <div className="flex justify-between gap-4">
            <span className="min-w-0 break-words first-letter:uppercase">{item.friendlyText}</span>
            {item.measure && <span className="shrink-0 tabular-nums text-text-tertiary">{fmtGrams(item.grams)}</span>}
          </div>
          {item.substitutions.length > 0 && <Substitutions subs={item.substitutions} />}
        </li>
      ))}
    </ul>
  );
}

function MealNote({ text }: { text: string }) {
  return (
    <p className="flex gap-2 rounded-sm bg-surface-muted px-4 py-2 type-body-sm text-text-secondary">
      <MessageSquareText aria-hidden="true" className="mt-1 size-4 shrink-0" />
      <span className="min-w-0 whitespace-pre-line break-words">{text}</span>
    </p>
  );
}

type Props = {
  meal: ResolvedMeal;
  /** Destaca a próxima refeição do dia. */
  next?: boolean;
  /** Registro de hoje, mostrado como badge no cabeçalho. */
  status?: CheckInStatus;
  /** Mostra a estimativa de kcal da opção visível. */
  showEstimate?: boolean;
  /** Nível do título: `h3` quando a refeição fica dentro da seção de uma dieta. */
  heading?: "h2" | "h3";
  /** Área do check-in. */
  children?: ReactNode;
};

/**
 * Refeição como o paciente vê: horário, alimentos com medida caseira e gramas,
 * substituições, opções em controle segmentado e a orientação da opção visível.
 */
export function PatientMealCard({ meal, next = false, status, showEstimate = false, heading: Heading = "h2", children }: Props) {
  const titleId = useId();
  const [optionIndex, setOptionIndex] = useState(0);
  const views = [
    { label: "Opção 1", items: meal.items, notes: meal.meal.notes, totals: meal.totals },
    ...meal.options.map((o) => ({ label: o.label, items: o.items, notes: o.option.notes, totals: o.totals })),
  ];
  const view = views[Math.min(optionIndex, views.length - 1)];
  const { totals, missing } = view.totals;
  const partial = missing.kcal.length > 0;

  return (
    <Card aria-labelledby={titleId} className={cn(next && "border-green-300 bg-primary-subtle")}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2 type-caption text-text-tertiary tabular-nums">
            <Clock aria-hidden="true" className="size-4" />
            {meal.meal.time}
            {next && " · próxima"}
          </span>
          <Heading id={titleId} className="type-h4 break-words">
            {meal.meal.name}
          </Heading>
        </div>
        {status && <CheckInBadge status={status} />}
      </div>

      {views.length > 1 && (
        <div className="flex flex-col gap-2">
          <p className="type-body-sm text-text-secondary">Escolha uma das opções para esta refeição.</p>
          <div className="overflow-x-auto">
            <Segmented
              label={`Opções para ${meal.meal.name}`}
              options={views.map((v, i) => ({ value: String(i), label: v.label }))}
              value={String(Math.min(optionIndex, views.length - 1))}
              onChange={(v) => setOptionIndex(Number(v))}
            />
          </div>
        </div>
      )}

      <FoodItems items={view.items} />
      {view.notes && <MealNote text={view.notes} />}
      {showEstimate && (
        <p className="type-caption text-text-tertiary tabular-nums">
          Cerca de {fmtKcal(totals.kcal)}
          {partial && " · alguns alimentos sem informação completa"}
        </p>
      )}
      {children}
    </Card>
  );
}
