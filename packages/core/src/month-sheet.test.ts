import { describe, expect, it } from "vitest";
import type { MonthPayment, MonthSummary } from "./month";
import { monthSheetFiles } from "./month-sheet";

const summary: MonthSummary = {
  receivedCents: 24950,
  paidCents: 30000,
  refundedCents: 5050,
  sessionsDone: 4,
  sessionsMissed: 1,
  patientsSeen: 3,
  plansPublished: 2,
  newPatients: 6,
};
const payments: MonthPayment[] = [
  { id: "2", date: "2026-12-20", patientId: "p", patientName: "Ana Lima", kind: "devolucao", method: "transferencia", amountCents: 5050 },
  { id: "1", date: "2026-12-10", patientId: "p", patientName: "Ana Lima", kind: "pagamento", method: "cartao", amountCents: 30000 },
];

/** Linhas da aba como listas de valores, sem os estilos. */
function rows(withNames: boolean, tab: 1 | 2, list = payments): string[][] {
  const files = monthSheetFiles({ month: "2026-12", generatedOn: "2027-01-02", summary, payments: list, withNames });
  const xml = files.find((f) => f.path === `xl/worksheets/sheet${tab}.xml`)!.content;
  return [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((r) => [...r[1]!.matchAll(/<(?:v|t)(?: [^>]*)?>([^<]*)</g)].map((c) => c[1]!));
}

describe("monthSheetFiles", () => {
  it("resumo com os totais do mês", () => {
    const out = rows(true, 1);
    expect(out[0]).toEqual(["Resumo de dezembro de 2026"]);
    expect(out).toEqual(
      expect.arrayContaining([
        ["Gerado em", "46389"],
        ["Recebido", "249.5"],
        ["Pagamentos", "300"],
        ["Devoluções", "-50.5"],
        ["Consultas realizadas", "4"],
        ["Pacientes atendidos", "3"],
        ["Faltas", "1"],
        ["Planos publicados", "2"],
        ["Pacientes novos", "6"],
      ]),
    );
  });

  it("recebimentos com nomes: devolução negativa, e a soma bate com o recebido", () => {
    const out = rows(true, 2);
    expect(out).toEqual([
      ["Dia", "Paciente", "Tipo", "Forma", "Valor"],
      ["46376", "Ana Lima", "Devolução", "Transferência", "-50.5"],
      ["46366", "Ana Lima", "Pagamento", "Cartão", "300"],
    ]);
    expect(out.slice(1).reduce((sum, r) => sum + Number(r.at(-1)), 0)).toBe(summary.receivedCents / 100);
  });

  it("sem nomes, a coluna some e o nome não aparece em nenhum arquivo", () => {
    // Linhas inteiras: nem nome, nem id do paciente.
    expect(rows(false, 2)).toEqual([
      ["Dia", "Tipo", "Forma", "Valor"],
      ["46376", "Devolução", "Transferência", "-50.5"],
      ["46366", "Pagamento", "Cartão", "300"],
    ]);
    expect(JSON.stringify(monthSheetFiles({ month: "2026-12", generatedOn: "2027-01-02", summary, payments, withNames: false }))).not.toContain("Ana");
  });

  it("mês sem recebimentos traz só o cabeçalho", () => {
    expect(rows(true, 2, [])).toHaveLength(1);
  });
});
