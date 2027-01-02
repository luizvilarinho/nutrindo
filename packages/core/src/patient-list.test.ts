import { describe, expect, it } from "vitest";
import { buildPatientRow, filterPatientRows, sortPatientRows, type PatientRow } from "./patient-list";
import { adherenceOf } from "./test-fixtures";

function row(id: string, name: string, values: Partial<PatientRow> = {}): PatientRow {
  return {
    id,
    name,
    email: null,
    phone: null,
    birthDate: null,
    objective: "",
    active: true,
    access: "sem-convite",
    invite: null,
    listStatus: "sem-plano",
    currentPlan: null,
    hasDraft: false,
    lastCheckInAt: null,
    adherence7: adherenceOf(),
    attention: null,
    recentNote: null,
    dueCents: 0,
    ...values,
  };
}

const published = (firstOpenedAt: string | null, publishedAt = "2026-11-20T12:00:00.000Z") => ({ id: "pl", publishedAt, firstOpenedAt });

const rows = [
  row("1", "Marina Costa", { currentPlan: published("2026-11-21T12:00:00.000Z"), listStatus: "publicado", access: "ativo", lastCheckInAt: "2026-11-30T12:00:00.000Z", adherence7: adherenceOf({ followedPct: 80 }) }),
  row("2", "Rafael Lima", { currentPlan: published(null), listStatus: "nao-lido", access: "convite-pendente", attention: { reason: "nao-lido", value: 4, since: null } }),
  row("3", "Ana Souza", { hasDraft: true, listStatus: "rascunho", attention: { reason: "convite-pendente", value: 2, since: null }, access: "convite-pendente" }),
  row("4", "Beatriz Ramos", { active: false, access: "inativo" }),
  row("5", "Tiago Alves", { currentPlan: published("2026-11-21T12:00:00.000Z", "2026-11-10T12:00:00.000Z"), listStatus: "publicado", access: "ativo", adherence7: adherenceOf({ followedPct: 40 }), attention: { reason: "sem-checkin", value: 6, since: null } }),
];
const ids = (list: PatientRow[]) => list.map((r) => r.id);

describe("filtros da lista de pacientes", () => {
  it("situação e busca sem acento", () => {
    expect(ids(filterPatientRows(rows))).toEqual(["1", "2", "3", "5"]);
    expect(ids(filterPatientRows(rows, { situation: "inativos" }))).toEqual(["4"]);
    expect(ids(filterPatientRows(rows, { query: "rafa" }))).toEqual(["2"]);
  });

  it("plano, foco e acesso", () => {
    expect(ids(filterPatientRows(rows, { plan: "publicado" }))).toEqual(["1", "2", "5"]);
    expect(ids(filterPatientRows(rows, { plan: "nao-lido" }))).toEqual(["2"]);
    expect(ids(filterPatientRows(rows, { plan: "rascunho" }))).toEqual(["3"]);
    expect(ids(filterPatientRows(rows, { plan: "sem-plano", situation: "todos" }))).toEqual(["4"]);
    expect(ids(filterPatientRows(rows, { focus: "atencao" }))).toEqual(["2", "3", "5"]);
    expect(ids(filterPatientRows(rows, { focus: "sem-checkin" }))).toEqual(["5"]);
    expect(ids(filterPatientRows(rows, { focus: "sem-plano" }))).toEqual(["3"]);
    expect(ids(filterPatientRows(rows, { access: "convite-pendente" }))).toEqual(["2", "3"]);
  });
});

describe("filtro de valor a receber", () => {
  it("só quem tem valor; o inativo aparece em todos", () => {
    const list = [row("1", "Ana", { dueCents: 20000 }), row("2", "Bia"), row("3", "Caio", { dueCents: 100, active: false, access: "inativo" })];
    expect(ids(filterPatientRows(list, { focus: "a-receber" }))).toEqual(["1"]);
    expect(ids(filterPatientRows(list, { focus: "a-receber", situation: "todos" }))).toEqual(["1", "3"]);
    expect(ids(filterPatientRows(list, { focus: "atencao", situation: "todos" }))).toEqual([]);
  });
});

describe("ordenação da lista de pacientes", () => {
  it("por nome, menor adesão e último check-in mais antigo (sem dado vai para o fim)", () => {
    expect(ids(sortPatientRows([...rows], "nome"))).toEqual(["3", "4", "1", "2", "5"]);
    expect(ids(sortPatientRows([...rows], "adesao"))).toEqual(["5", "1", "3", "4", "2"]);
    expect(ids(sortPatientRows([...rows], "checkin"))).toEqual(["5", "2", "1", "3", "4"]);
  });
});

describe("buildPatientRow", () => {
  it("resume paciente, planos e convite", () => {
    const r = buildPatientRow({
      patient: { id: "1", name: "Marina", email: "m@x.com", phone: null, birthDate: null, objective: "", active: true, invite: { token: "t", status: "pendente", channel: "link", sentAt: "2026-11-30T12:00:00.000Z" } },
      plans: { listStatus: "rascunho", current: null, drafts: [{ id: "d" }] },
      lastCheckIn: null,
      adherence7: adherenceOf(),
      attention: null,
      recentNote: null,
      dueCents: 30000,
    });
    expect(r).toMatchObject({ dueCents: 30000, access: "convite-pendente", hasDraft: true, currentPlan: null, invite: { token: "t", status: "pendente" } });
  });
});
