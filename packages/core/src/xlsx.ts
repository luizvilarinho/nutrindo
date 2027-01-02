// Planilha do Excel (.xlsx) mínima: abas com textos, números, dinheiro e datas. Um .xlsx é um .zip de arquivos XML;
// aqui saem só os arquivos, e o .zip é montado no navegador (como na exportação completa).
import { daysBetween } from "./dates";

/** `cents` e `date` ("AAAA-MM-DD") viram número e data de verdade, para somar e ordenar no Excel. */
export type XlsxCell = string | number | { cents: number } | { date: string } | { title: string; right?: boolean } | null;
export type XlsxSheet = {
  /** Até 31 caracteres, sem : \ / ? * [ ]. */
  name: string;
  /** Largura de cada coluna, em caracteres. */
  widths: number[];
  rows: XlsxCell[][];
  /** Mantém a primeira linha (cabeçalho) à vista ao rolar. */
  freezeHeader?: boolean;
};
export type XlsxFile = { path: string; content: string };

const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** Dia zero da contagem de datas do Excel. */
const EPOCH = "1899-12-30";

/** Posição de cada estilo em `cellXfs`, no arquivo de estilos. */
const STYLE = { title: 1, money: 2, date: 3, titleRight: 4 };

const STYLES = `${HEADER}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$ &quot;#,##0.00;-&quot;R$ &quot;#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** Escapa o texto e tira os caracteres que o XML não aceita (um só deles já impede o Excel de abrir o arquivo). */
function xml(text: string): string {
  return text
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Posição (a partir de 0) → letra da coluna; até 26 colunas. */
function column(index: number): string {
  return String.fromCharCode(65 + index);
}

/** Texto vai sempre como texto: um nome começando com "=" não vira fórmula. */
function cellXml(ref: string, value: XlsxCell): string {
  if (value === null) return "";
  const number = (v: number, style = 0) => `<c r="${ref}"${style ? ` s="${style}"` : ""}><v>${v}</v></c>`;
  const text = (v: string, style = 0) =>
    `<c r="${ref}"${style ? ` s="${style}"` : ""} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  if (typeof value === "string") return text(value);
  if (typeof value === "number") return number(value);
  if ("title" in value) return text(value.title, value.right ? STYLE.titleRight : STYLE.title);
  if ("date" in value) return number(daysBetween(EPOCH, value.date), STYLE.date);
  return number(value.cents / 100, STYLE.money);
}

/** Ao imprimir, todas as colunas cabem na largura de uma folha A4. */
function sheetXml({ widths, rows, freezeHeader }: XlsxSheet): string {
  const view = freezeHeader
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : "";
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const data = rows
    .map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => cellXml(`${column(c)}${r + 1}`, cell)).join("")}</row>`)
    .join("");
  return `${HEADER}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${view}<cols>${cols}</cols><sheetData>${data}</sheetData><pageSetup paperSize="9" fitToHeight="0"/></worksheet>`;
}

/** Arquivos de dentro do .xlsx, na ordem em que devem ir para o .zip. */
export function xlsxFiles(sheets: XlsxSheet[]): XlsxFile[] {
  const list = (item: (sheet: XlsxSheet, n: number) => string) => sheets.map((s, i) => item(s, i + 1)).join("");
  const styles = sheets.length + 1;
  return [
    {
      path: "[Content_Types].xml",
      content: `${HEADER}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${list((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
    },
    {
      path: "_rels/.rels",
      content: `${HEADER}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      path: "xl/workbook.xml",
      content: `${HEADER}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${list((s, n) => `<sheet name="${xml(s.name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    },
    {
      path: "xl/_rels/workbook.xml.rels",
      content: `${HEADER}<Relationships xmlns="${PACKAGE}/relationships">${list((_, n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${styles}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    },
    { path: "xl/styles.xml", content: STYLES },
    ...sheets.map((s, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, content: sheetXml(s) })),
  ];
}
