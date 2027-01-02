import { describe, expect, it } from "vitest";
import { xlsxFiles, type XlsxCell } from "./xlsx";

const sheet = (rows: XlsxCell[][]) => xlsxFiles([{ name: "Aba", widths: [10], rows }]).at(-1)!.content;

describe("xlsxFiles", () => {
  it("datas e dinheiro viram número, com o formato certo", () => {
    expect(sheet([[{ date: "2026-12-31" }, { cents: -5050 }, 3]])).toContain(
      '<row r="1"><c r="A1" s="3"><v>46387</v></c><c r="B1" s="2"><v>-50.5</v></c><c r="C1"><v>3</v></c></row>',
    );
  });

  it("texto é escapado, nunca vira fórmula e perde o que o XML não aceita", () => {
    const out = sheet([['=1+1 <b> & "x"'], ["Ana\u0000\u000b\ud800 João 🍎"]]);
    expect(out).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;b&gt; &amp; &quot;x&quot;</t>');
    expect(out).toContain(">Ana João 🍎<");
    expect(out).not.toContain("<f>");
  });

  it("os estilos 2 e 3 são os formatos de dinheiro e de data, e o cabeçalho pode ficar fixo", () => {
    const files = xlsxFiles([{ name: "Aba", widths: [10], rows: [], freezeHeader: true }]);
    const styles = files.find((f) => f.path === "xl/styles.xml")!.content;
    const formats = [...styles.split("<cellXfs")[1]!.matchAll(/<xf numFmtId="(\d+)"/g)].map((m) => m[1]);
    expect(formats.slice(2, 4)).toEqual(["164", "165"]);
    expect(styles).toContain('numFmtId="164" formatCode="&quot;R$ &quot;#,##0.00');
    expect(styles).toContain('numFmtId="165" formatCode="dd/mm/yyyy"');
    expect(files.at(-1)!.content).toContain('ySplit="1"');
  });

  it("célula vazia não desloca as seguintes", () => {
    expect(sheet([[null, "b"]])).toContain('<row r="1"><c r="B1"');
  });

  it("cada aba entra no índice, nas relações e nos tipos", () => {
    const files = xlsxFiles([
      { name: "Um", widths: [], rows: [] },
      { name: "Dois", widths: [], rows: [] },
    ]);
    expect(files[0]!.path).toBe("[Content_Types].xml");
    const content = (path: string) => files.find((f) => f.path === path)!.content;
    for (const n of [1, 2]) {
      expect(content("[Content_Types].xml")).toContain(`/xl/worksheets/sheet${n}.xml`);
      expect(content("xl/_rels/workbook.xml.rels")).toContain(`Target="worksheets/sheet${n}.xml"`);
      expect(content("xl/workbook.xml")).toContain(`sheetId="${n}" r:id="rId${n}"`);
      expect(files.map((f) => f.path)).toContain(`xl/worksheets/sheet${n}.xml`);
    }
  });
});
