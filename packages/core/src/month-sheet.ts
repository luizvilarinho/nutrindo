// Planilha do mês: uma aba com os totais e outra com os recebimentos, como na tela do mês.
import { PAYMENT_METHOD_LABELS } from "./care";
import { monthDays } from "./dates";
import type { MonthPayment, MonthSummary } from "./month";
import { xlsxFiles, type XlsxCell, type XlsxFile } from "./xlsx";

type Input = {
  /** "AAAA-MM". */
  month: string;
  /** Dia em que a planilha foi gerada, "AAAA-MM-DD": o mês não é travado, e os números podem mudar depois. */
  generatedOn: string;
  summary: MonthSummary;
  payments: MonthPayment[];
  /** Sem os nomes, a coluna "Paciente" não existe. */
  withNames: boolean;
};

function monthName(month: string): string {
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${monthDays(month)[0]!}T12:00:00Z`));
}

/** Devolução sai com valor negativo, para a soma da coluna bater com o recebido. */
export function monthSheetFiles({ month, generatedOn, summary, payments, withNames }: Input): XlsxFile[] {
  const resumo: XlsxCell[][] = [
    [{ title: `Resumo de ${monthName(month)}` }],
    ["Gerado em", { date: generatedOn }],
    [],
    [{ title: "Recebido" }, { cents: summary.receivedCents }],
    ["Pagamentos", { cents: summary.paidCents }],
    ["Devoluções", { cents: 0 - summary.refundedCents }],
    [],
    ["Consultas realizadas", summary.sessionsDone],
    ["Pacientes atendidos", summary.patientsSeen],
    ["Faltas", summary.sessionsMissed],
    ["Planos publicados", summary.plansPublished],
    ["Pacientes novos", summary.newPatients],
    [],
    ["Recebido conta pelo dia do pagamento, não da consulta."],
    ["Planos publicados conta no máximo um por paciente."],
  ];
  const titles = ["Dia", ...(withNames ? ["Paciente"] : []), "Tipo", "Forma"];
  const recebimentos: XlsxCell[][] = [
    [...titles.map((title) => ({ title })), { title: "Valor", right: true }],
    ...payments.map((p): XlsxCell[] => {
      const refund = p.kind === "devolucao";
      return [
        { date: p.date },
        ...(withNames ? [p.patientName] : []),
        refund ? "Devolução" : "Pagamento",
        PAYMENT_METHOD_LABELS[p.method],
        { cents: refund ? -p.amountCents : p.amountCents },
      ];
    }),
  ];
  return xlsxFiles([
    { name: "Resumo", widths: [24, 16], rows: resumo },
    { name: "Recebimentos", widths: [12, ...(withNames ? [36] : []), 14, 16, 16], rows: recebimentos, freezeHeader: true },
  ]);
}
