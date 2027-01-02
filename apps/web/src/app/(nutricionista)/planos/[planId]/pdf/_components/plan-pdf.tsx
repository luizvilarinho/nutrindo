"use client";

import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { NotFoundState } from "@/components/domain/not-found-state";
import { PageContainer } from "@/components/page-container";
import { Button, buttonClasses } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { fmtDateFull, fmtGrams, fmtKcal, fmtNumber, fmtNutrient, fmtPhone, toISODate } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { isNotFound } from "@/lib/api/errors";
import { useFoodsMap } from "@/lib/api/foods";
import { usePdfData } from "@/lib/api/plans";
import { isPartial, mealFoodIds, type NutrientSum, resolveDays, type ResolvedDay, type ResolvedItem, type ResolvedMeal, type ResolvedPlanItem, TACO_CITATION, uncoveredWeekdays, weekdaysText } from "@nutrindo/core";

function Estimate({ totals, label }: { totals: NutrientSum; label: string }) {
  const t = totals.totals;
  return (
    <p className="type-caption tabular-nums text-text-secondary">
      {label}: {fmtKcal(t.kcal)} · Proteína {fmtNumber(t.proteinG, 1)} g · Carboidrato {fmtNumber(t.carbsG, 1)} g · Gordura{" "}
      {fmtNumber(t.fatG, 1)} g{isPartial(totals.missing) && " · parcial"}
    </p>
  );
}

const TD = "px-2 py-2 align-top";

function Row({ item, sub, numbers }: { item: ResolvedItem; sub?: boolean; numbers: boolean }) {
  return (
    <tr className={cn("border-t border-border", sub && "italic text-text-secondary")}>
      <td className={cn(TD, sub && "pl-6")}>{sub ? `ou ${item.name}` : item.name}</td>
      <td className={TD}>{item.measureText ?? "—"}</td>
      <td className={cn(TD, "text-right tabular-nums whitespace-nowrap")}>{fmtGrams(item.grams)}</td>
      {numbers && <td className={cn(TD, "text-right tabular-nums whitespace-nowrap")}>{item.invalid ? "—" : fmtNutrient(item.nutrients.kcal, 0)}</td>}
    </tr>
  );
}

function OptionBlock({
  title,
  items,
  notes,
  totals,
  numbers,
}: {
  title: string | null;
  items: ResolvedPlanItem[];
  notes: string;
  totals: NutrientSum;
  numbers: boolean;
}) {
  return (
    <div className="flex break-inside-avoid flex-col gap-2">
      {title && <h3 className="type-body-sm font-semibold text-text">{title}</h3>}
      <table className="w-full border-collapse type-body-sm">
        <thead>
          <tr className="text-left type-caption text-text-tertiary">
            <th scope="col" className={cn(TD, "font-medium")}>
              Alimento
            </th>
            <th scope="col" className={cn(TD, "font-medium")}>
              Medida caseira
            </th>
            <th scope="col" className={cn(TD, "text-right font-medium")}>
              Gramas
            </th>
            {numbers && (
              <th scope="col" className={cn(TD, "text-right font-medium")}>
                kcal
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <Fragment key={i.id}>
              <Row item={i} numbers={numbers} />
              {i.substitutions.map((s) => (
                <Row key={s.id} item={s} sub numbers={numbers} />
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      {notes.trim() && <p className="break-words whitespace-pre-line type-body-sm text-text-secondary">Orientação: {notes}</p>}
      {numbers && <Estimate totals={totals} label="Estimativa" />}
    </div>
  );
}

function MealSection({ m, numbers }: { m: ResolvedMeal; numbers: boolean }) {
  return (
    <section className="flex flex-col gap-4 border-t border-border pt-4">
      <h2 className="flex items-baseline gap-4 type-h4">
        <span className="type-body-sm tabular-nums text-text-tertiary">{m.meal.time}</span>
        {m.meal.name}
      </h2>
      <OptionBlock title={m.options.length ? "Opção 1" : null} items={m.items} notes={m.meal.notes} totals={m.totals} numbers={numbers} />
      {m.options.map((o) => (
        <Fragment key={o.option.id}>
          <div className="flex items-center gap-4 type-caption text-text-tertiary" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            ou
            <span className="h-px flex-1 bg-border" />
          </div>
          <OptionBlock title={o.label} items={o.items} notes={o.option.notes} totals={o.totals} numbers={numbers} />
        </Fragment>
      ))}
    </section>
  );
}

/** Refeições e total de uma dieta; com mais de uma no plano, com o nome e os dias da semana dela. */
function DietSection({ day, numbers }: { day: ResolvedDay; numbers: boolean }) {
  const { meals, totals: sum } = day.plan;
  const t = sum.totals;
  return (
    <>
      {day.id && (
        <div className="flex break-inside-avoid break-after-avoid flex-col border-t-2 border-border-strong pt-4">
          <h2 className="type-h3 break-words">{day.name}</h2>
          <p className="type-body-sm text-text-secondary">
            {day.weekdays.length > 0 ? weekdaysText(day.weekdays, "longo").replace(/^./, (c) => c.toUpperCase()) : "Sem dia da semana"}
          </p>
        </div>
      )}
      {meals.length === 0 && <p className="type-body-sm text-text-secondary">{day.id ? "Esta dieta" : "Este plano"} ainda não tem refeições.</p>}
      {meals.map((m) => (
        <MealSection key={m.meal.id} m={m} numbers={numbers} />
      ))}
      {numbers && meals.length > 0 && (
        <section className="flex break-inside-avoid flex-col gap-2 rounded-sm bg-surface-muted px-4 py-4">
          <h2 className="type-body font-semibold">{day.id ? `Total estimado do dia · ${day.name}` : "Total estimado do dia"}</h2>
          <p className="type-body-sm tabular-nums">
            {fmtKcal(t.kcal)} · Proteína {fmtNumber(t.proteinG, 1)} g · Carboidrato {fmtNumber(t.carbsG, 1)} g · Gordura {fmtNumber(t.fatG, 1)} g ·
            Fibra {fmtNumber(t.fiberG, 1)} g{isPartial(sum.missing) && " · parcial"}
          </p>
          <p className="type-caption text-text-secondary">
            Valores estimados. Total estimado considerando a Opção 1 de cada refeição. Substituições e demais opções não entram na soma.
          </p>
          {isPartial(sum.missing) && (
            <p className="type-caption text-text-secondary">
              Parcial: alguns alimentos não têm todos os nutrientes informados ({Array.from(new Set(Object.values(sum.missing).flat())).join(", ")}).
            </p>
          )}
        </section>
      )}
    </>
  );
}

/** Pré-visualização do plano em folha A4 e impressão pelo navegador (Salvar como PDF). */
export function PlanPdf({ planId }: { planId: string }) {
  const query = usePdfData(planId);
  // Versão publicada resolve pelos valores congelados; rascunho, pelos atuais do catálogo.
  const foods = useFoodsMap(query.data ? mealFoodIds(query.data.plan.meals) : []);
  const [numbersChoice, setNumbersChoice] = useState<boolean | null>(null);
  const loaded = query.data;
  // O navegador sugere o título da página como nome do arquivo ao salvar em PDF.
  const fileTitle = loaded
    ? `Plano alimentar - ${loaded.patient.name || "Paciente"} - ${toISODate(loaded.plan.publishedAt ?? loaded.plan.updatedAt)}`
    : null;
  useEffect(() => {
    if (!fileTitle) return;
    const previous = document.title;
    document.title = fileTitle;
    return () => {
      // Ao sair, a próxima página pode já ter posto o título dela: só desfaz se ainda for o do arquivo.
      if (document.title === fileTitle) document.title = previous;
    };
  }, [fileTitle]);

  if (isNotFound(query.error)) {
    return (
      <PageContainer>
        <NotFoundState title="Plano não encontrado" description="Ele pode ter sido excluído." backHref="/pacientes" backLabel="Voltar para Pacientes" />
      </PageContainer>
    );
  }

  if (query.isPending || foods.isPending) return <PageSkeleton />;
  if (query.isError || foods.isError) {
    return (
      <PageContainer>
        <Card>
          <ErrorState onRetry={() => (query.isError ? query.refetch() : foods.refetch())} />
        </Card>
      </PageContainer>
    );
  }

  const { plan, patient, nutritionist: n } = query.data;
  const numbers = numbersChoice ?? !patient.hideNumbers;
  const days = resolveDays(foods.map, plan, { byTime: true });
  const free = uncoveredWeekdays(plan);
  const contact = [n.phone ? fmtPhone(n.phone) : null, n.email].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-6 px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 print:p-0">
      <div className="mx-auto flex w-full max-w-[210mm] flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between print:hidden">
        <Link href={`/planos/${plan.id}`} className={buttonClasses("ghost", "md", "self-start")}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Voltar ao plano
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Checkbox label="Incluir calorias e macros (estimativas)" checked={numbers} onChange={(e) => setNumbersChoice(e.target.checked)} />
          <Button variant="primary" onClick={() => window.print()}>
            <Printer aria-hidden="true" className="size-4" />
            Imprimir ou salvar em PDF
          </Button>
        </div>
        <p className="w-full type-body-sm text-text-secondary">
          Na janela de impressão, escolha Salvar como PDF e desmarque Cabeçalhos e rodapés, para o endereço da página não sair no arquivo.
        </p>
      </div>

      <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 rounded-md border border-border bg-surface p-6 text-text shadow-sm sm:p-12 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:justify-between print:flex-row print:justify-between">
          <div className="flex flex-col">
            <span className="type-h4">{n.name}</span>
            <span className="type-body-sm text-text-secondary">
              CRN-{n.crnRegion} {n.crnNumber}
            </span>
            {contact && <span className="type-body-sm tabular-nums text-text-secondary">{contact}</span>}
          </div>
          <div className="flex flex-col sm:text-right print:text-right">
            <span className="type-overline text-text-tertiary">Plano alimentar</span>
            <span className="type-body font-semibold">{patient.name || "Paciente"}</span>
            <span className="type-body-sm tabular-nums text-text-secondary">
              {plan.publishedAt ? `Publicado em ${fmtDateFull(plan.publishedAt)}` : `Rascunho de ${fmtDateFull(plan.updatedAt)}`}
            </span>
            {plan.endsOn && plan.status !== "arquivado" && <span className="type-body-sm tabular-nums text-text-secondary">Válido até {fmtDateFull(plan.endsOn)}</span>}
          </div>
        </header>

        {plan.status === "rascunho" && (
          <p className="rounded-sm border-l-2 border-warning bg-warning-bg px-4 py-2 type-body-sm font-semibold text-warning-text">
            Rascunho — não publicado
          </p>
        )}
        {plan.status === "arquivado" && plan.archivedAt && (
          <p className="rounded-sm border-l-2 border-info bg-info-bg px-4 py-2 type-body-sm text-info">
            Versão encerrada em {fmtDateFull(plan.archivedAt)}.
          </p>
        )}

        <h1 className="type-h2">{plan.title}</h1>

        {days.map((d) => (
          <DietSection key={d.id} day={d} numbers={numbers} />
        ))}
        {plan.days && free.length > 0 && <p className="type-body-sm text-text-secondary">Sem dieta em: {weekdaysText(free, "longo")}.</p>}

        {plan.supplements?.trim() && (
          <section className="flex break-inside-avoid flex-col gap-2 border-t border-border pt-4">
            <h2 className="type-h4">Suplementação</h2>
            <p className="break-words whitespace-pre-line type-body-sm">{plan.supplements}</p>
          </section>
        )}

        {plan.generalNotes.trim() && (
          <section className="flex break-inside-avoid flex-col gap-2 border-t border-border pt-4">
            <h2 className="type-h4">Orientações gerais</h2>
            <p className="break-words whitespace-pre-line type-body-sm">{plan.generalNotes}</p>
          </section>
        )}

        <footer className="flex flex-col border-t border-border pt-4 type-caption text-text-tertiary">
          <span>{TACO_CITATION}</span>
          <span>Gerado pelo Nutrindo em {fmtDateFull(new Date())}</span>
        </footer>
      </article>
    </div>
  );
}
