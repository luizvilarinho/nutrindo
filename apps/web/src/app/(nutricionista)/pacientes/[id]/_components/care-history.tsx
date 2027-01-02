"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { fmtDateFull } from "@/lib/format";
import { fmtCents, PAYMENT_METHOD_LABELS, type CareEntry, type CarePackage } from "@nutrindo/core";
import { STATE_LABELS } from "../_lib/care";

const PAGE_SIZE = 20;

type Line = { title: string; amount: string | null; badge: string | null; notes: string[] };

/** Textos de uma linha do histórico. */
function describe(entry: CareEntry, pkg: CarePackage | undefined): Line {
  const voided = (word: string) => (entry.voidedAt ? word : null);
  switch (entry.type) {
    case "contratacao":
      return {
        title: "Contratação",
        amount: pkg ? fmtCents(pkg.priceCents) : null,
        badge: pkg ? STATE_LABELS[pkg.state] : null,
        notes: pkg && pkg.unreceivedCents > 0 ? [`${fmtCents(pkg.unreceivedCents)} ficaram sem receber`] : [],
      };
    case "pagamento": {
      const refund = entry.kind === "devolucao";
      return {
        title: `${refund ? "Devolução" : "Pagamento"} · ${PAYMENT_METHOD_LABELS[entry.method]}`,
        amount: `${refund ? "− " : ""}${fmtCents(entry.amountCents)}`,
        badge: voided(refund ? "Anulada" : "Anulado"),
        notes: entry.note ? [entry.note] : [],
      };
    }
    case "consulta": {
      const missed = entry.result === "falta";
      const title = missed
        ? `Falta · ${entry.packageId ? "descontou do saldo" : "não descontou"}`
        : `Consulta realizada${entry.packageId ? "" : " · cortesia"}`;
      return { title, amount: null, badge: voided("Anulada"), notes: [] };
    }
  }
}

type Props = {
  history: CareEntry[];
  packages: CarePackage[];
  /** Ações da linha; vazio esconde o menu. */
  actionsFor: (entry: CareEntry, pkg: CarePackage | undefined) => MenuItem[];
};

/** Tudo o que foi lançado para o paciente, do mais recente para o mais antigo. */
export function CareHistory({ history, packages, actionsFor }: Props) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  const byId = new Map(packages.map((p) => [p.id, p]));
  const rows = history.slice(0, visible);
  const hidden = history.length - rows.length;

  return (
    // Sem recorte: o menu de uma linha pode passar da borda do cartão.
    <Card padding="flush" aria-labelledby="historico-consultas" className="overflow-visible!">
      <CardHeader inset id="historico-consultas" title="Histórico" />
      <ul>
        {rows.map((entry, i) => {
          const pkg = entry.packageId ? byId.get(entry.packageId) : undefined;
          const line = describe(entry, pkg);
          const items = actionsFor(entry, pkg);
          const voided = entry.voidedAt !== null;
          return (
            <li
              key={`${entry.type}-${entry.id}`}
              className={cn(
                "grid min-h-16 items-center gap-x-4 border-t border-border py-2 pr-2 pl-4 type-body-sm sm:py-2 sm:pr-4 sm:pl-6",
                "grid-cols-[auto_minmax(0,1fr)_48px] [grid-template-areas:'date_value_menu'_'text_text_menu']",
                "sm:grid-cols-[96px_minmax(0,1fr)_auto_40px] sm:[grid-template-areas:'date_text_value_menu']",
              )}
            >
              <span className="tabular-nums text-text-secondary [grid-area:date]">{fmtDateFull(entry.date)}</span>
              <div className="flex min-w-0 flex-col [grid-area:text]">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <span className={cn("font-medium", voided ? "text-text-tertiary line-through" : "text-text")}>{line.title}</span>
                  {line.badge && <Badge>{line.badge}</Badge>}
                </span>
                {pkg && (
                  <span className={cn("line-clamp-2 break-words", voided ? "text-text-tertiary line-through" : "text-text-secondary")}>
                    {pkg.description}
                  </span>
                )}
                {line.notes.map((note) => (
                  <span key={note} className="break-words text-text-tertiary">
                    {note}
                  </span>
                ))}
              </div>
              <span
                className={cn(
                  "text-right font-medium whitespace-nowrap tabular-nums [grid-area:value]",
                  voided ? "text-text-tertiary line-through" : "text-text",
                )}
              >
                {line.amount}
              </span>
              <span className="[grid-area:menu]">
                {items.length > 0 && (
                  <Menu
                    label={`Mais ações de ${line.title}, ${fmtDateFull(entry.date)}`}
                    items={items}
                    // Nas últimas linhas abre para cima: embaixo o menu sairia da tela.
                    side={i >= rows.length - 3 ? "top" : "bottom"}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <div className="flex justify-center border-t border-border p-4">
          <Button onClick={() => setVisible((v) => v + PAGE_SIZE)}>Mostrar mais {Math.min(hidden, PAGE_SIZE)}</Button>
        </div>
      )}
    </Card>
  );
}
