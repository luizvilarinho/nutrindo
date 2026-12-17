import { describe, expect, it } from "vitest";
import { parseCsv, readPatientsCsv, toCsv } from "./csv";

const TODAY = "2026-12-01";

describe("parseCsv", () => {
  it("detecta ; e , e respeita aspas (inclusive aspas duplicadas e quebra de linha)", () => {
    expect(parseCsv('a;b\n1;"x; y"').rows).toEqual([["a", "b"], ["1", "x; y"]]);
    expect(parseCsv('a,b\r\n1,"diz ""oi"""').rows).toEqual([["a", "b"], ["1", 'diz "oi"']]);
    const t = parseCsv('nome;obs\n"Ana";"linha 1\nlinha 2"\nBia;ok');
    expect(t.rows[1]).toEqual(["Ana", "linha 1\nlinha 2"]);
    expect(t.lines).toEqual([1, 2, 4]);
  });

  it("aponta a aspa sem par", () => {
    expect(parseCsv('nome\n"Ana').unclosedQuoteLine).toBe(2);
  });
});

describe("readPatientsCsv", () => {
  it("lê cabeçalho com acento, data brasileira e atendimento remoto", () => {
    const r = readPatientsCsv("Nome;E-mail;Telefone;Data_Nascimento;Sexo;Objetivo;Atendimento remoto\nMaria;maria@x.com;(11) 91234-5678;15/03/1990;F;Emagrecer;sim", new Set(), TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows[0]!.data).toEqual({
      name: "Maria",
      email: "maria@x.com",
      phone: "11912345678",
      birthDate: "1990-03-15",
      sex: "F",
      objective: "Emagrecer",
      remoteCare: true,
    });
  });

  it("marca as linhas inválidas com o motivo", () => {
    const text = [
      "nome,email,telefone,data_nascimento,sexo",
      "A,,,,",
      "Bia,bia@x,,,",
      "Caio,caio@x.com,123,,",
      "Davi,ja@x.com,,,",
      "Eva,eva@x.com,,31/02/1990,",
      "Fábio,fabio@x.com,,02/12/2026,X",
      "Gil,eva@x.com,,,",
    ].join("\n");
    const r = readPatientsCsv(text, new Set(["ja@x.com"]), TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows.map((x) => x.errors)).toEqual([
      ["Nome com menos de 2 letras"],
      ["E-mail inválido"],
      ["Telefone inválido (use DDD e número)"],
      ["E-mail já cadastrado em outro paciente"],
      ["Data de nascimento inválida (use DD/MM/AAAA)"],
      ["Data de nascimento no futuro", "Sexo inválido (use F ou M)"],
      ["E-mail repetido no arquivo"],
    ]);
    expect(r.rows.every((x) => x.data === null)).toBe(true);
  });

  it("lista as colunas que não são do modelo", () => {
    const r = readPatientsCsv("Nome;Celular;E-mail;Data de nascimento\nMaria;11912345678;maria@x.com;15/03/1990", new Set(), TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ignoredColumns).toEqual(["Celular", "Data de nascimento"]);
    expect(r.rows[0]!.data?.phone).toBeNull();
  });

  it("erros de arquivo", () => {
    expect(readPatientsCsv("", new Set(), TODAY)).toEqual({ ok: false, error: "O arquivo está vazio." });
    expect(readPatientsCsv("email;telefone\nx@x.com;", new Set(), TODAY).ok).toBe(false);
    expect(readPatientsCsv("nome;email\n", new Set(), TODAY)).toEqual({ ok: false, error: "O arquivo só tem o cabeçalho. Inclua uma linha por paciente." });
  });
});

describe("toCsv", () => {
  it("põe aspas onde precisa e neutraliza fórmula", () => {
    const csv = toCsv(
      [
        { nome: "Ana; Bia", obs: 'diz "oi"' },
        { nome: "=1+1", obs: null },
      ],
      [
        { header: "nome", value: (r) => r.nome },
        { header: "obs", value: (r) => r.obs },
      ],
    );
    expect(csv).toBe('nome;obs\r\n"Ana; Bia";"diz ""oi"""\r\n\'=1+1;');
  });
});
