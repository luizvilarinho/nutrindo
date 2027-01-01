import { describe, expect, it } from "vitest";
import { crc16, normalizePixKey, pixPayload, pixSettingsSchema, pixText, type PixKeyType } from "./pix";
import { fieldErrors } from "./schemas";

const RANDOM_KEY = "123e4567-e12b-12d1-a456-426655440000";
const TXID = "NT0123456789ABCDEF01";

describe("código Pix", () => {
  it("CRC do exemplo do manual do Banco Central", () => {
    const manual =
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
    expect(crc16(manual)).toBe("1D3D");
  });

  it("chave aleatória com valor, descrição e acento na cidade", () => {
    expect(pixPayload({ key: RANDOM_KEY, description: "Pacote de 4 consultas", holderName: "Ana Souza", city: "São Paulo", amountCents: 30000, txid: TXID })).toBe(
      "00020126830014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400000221Pacote de 4 consultas5204000053039865406300.005802BR5909Ana Souza6009Sao Paulo62240520NT0123456789ABCDEF0163042DE2",
    );
  });

  it("chave de 77 caracteres: sem descrição, nome e cidade cortados", () => {
    const key = `${"a".repeat(65)}@exemplo.com`;
    expect(
      pixPayload({
        key,
        description: "Pacote de 4 consultas",
        holderName: "Fernanda Oliveira de Albuquerque Cavalcanti",
        city: "São José do Rio Preto",
        amountCents: 5,
        txid: TXID,
      }),
    ).toBe(`00020126990014br.gov.bcb.pix0177${key}52040000530398654040.055802BR5925Fernanda Oliveira de Albu6015Sao Jose do Rio62240520NT0123456789ABCDEF016304AB7B`);
  });

  it("a descrição usa só o espaço que a chave deixa", () => {
    const code = (length: number) => pixPayload({ key: "a".repeat(length), description: "Pacote", holderName: "Ana", city: "Natal", amountCents: 100, txid: TXID });
    expect(code(73)).toContain(`0173${"a".repeat(73)}5204`);
    expect(code(72)).toContain(`0172${"a".repeat(72)}0201P5204`);
  });
});

it("pixText tira acento, emoji e símbolo e junta espaços", () => {
  expect(pixText("  Avaliação  nº 1 😀 — início ", 40)).toBe("Avaliacao n 1 inicio");
  expect(pixText("São José do Rio Preto", 12)).toBe("Sao Jose do");
  expect(pixText("😀", 10)).toBe("");
});

describe("chave Pix", () => {
  const cases: [PixKeyType, string, string | null][] = [
    ["cpf", "529.982.247-25", "52998224725"],
    ["cpf", "529.982.247-26", null],
    ["cpf", "111.111.111-11", null],
    ["cpf", "5299822472", null],
    ["cnpj", "12.ABC.345/01DE-35", "12ABC34501DE35"],
    ["cnpj", "12abc34501de35", "12ABC34501DE35"],
    ["cnpj", "11.222.333/0001-81", "11222333000181"],
    ["cnpj", "11.222.333/0001-82", null],
    ["cnpj", "00.000.000/0000-00", null],
    ["telefone", "(11) 98765-4321", "+5511987654321"],
    ["telefone", "+55 11 98765-4321", "+5511987654321"],
    ["telefone", "(55) 98765-4321", "+5555987654321"],
    ["telefone", "+55 55 98765-4321", "+5555987654321"],
    ["telefone", "98765-4321", null],
    ["email", " Ana@Exemplo.com ", "ana@exemplo.com"],
    ["email", "ana@", null],
    ["email", `${"a".repeat(66)}@exemplo.com`, null],
    ["aleatoria", RANDOM_KEY.toUpperCase(), RANDOM_KEY],
    ["aleatoria", RANDOM_KEY.replace(/-/g, ""), null],
    ["aleatoria", "", null],
  ];
  it.each(cases)("%s %s", (type, value, expected) => expect(normalizePixKey(type, value)).toBe(expected));
});

describe("dados para receber", () => {
  const valid = { keyType: "telefone", key: "(11) 98765-4321", holderName: "Ana Ribeiro", city: "São Paulo" };
  const errors = (values: object) => {
    const r = pixSettingsSchema.safeParse({ ...valid, ...values });
    return r.success ? {} : fieldErrors(r.error);
  };
  it("devolve a chave normalizada", () => {
    expect(pixSettingsSchema.parse(valid)).toEqual({ ...valid, key: "+5511987654321" });
  });
  it("mostra todos os erros de uma vez, com a mensagem do tipo", () => {
    expect(errors({ keyType: "cpf", key: "1", holderName: "😀😀", city: "" })).toEqual({
      key: "CPF inválido. Confira os 11 números.",
      holderName: "Informe o nome de quem recebe",
      city: "Informe a cidade",
    });
    expect(errors({ keyType: "aleatoria", key: "" })).toEqual({ key: "Chave aleatória inválida. Copie do app do seu banco, com os hífens." });
  });
});
