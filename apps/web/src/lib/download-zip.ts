import { strToU8, zipSync } from "fflate";

export type DownloadFile = { path: string; content: string };

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Monta o arquivo no navegador, com o conteúdo vindo da API, e baixa: .zip ou .xlsx (que também é um .zip). */
export function downloadZip(filename: string, files: DownloadFile[]): void {
  const zip = zipSync(Object.fromEntries(files.map((f) => [f.path, strToU8(f.content)])));
  const type = filename.endsWith(".xlsx") ? XLSX : "application/zip";
  const url = URL.createObjectURL(new Blob([zip as Uint8Array<ArrayBuffer>], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
