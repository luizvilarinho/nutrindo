import { describe, expect, it } from "vitest";
import { adherence, attentionList, dayStatus, firstPublishedAt, recentNote, todayActivity, type AttentionInput } from "./adherence";
import type { CheckIn } from "./domain";
import { adherenceOf } from "./test-fixtures";

const TZ = "America/Sao_Paulo";
// 02/12 em UTC, mas ainda 01/12 (23:30) em São Paulo.
const now = new Date("2026-12-02T02:30:00Z");
// Publicado em 29/11 às 10:00 de São Paulo.
const publishedAt = "2026-11-29T13:00:00.000Z";

function checkIn(id: string, date: string, status: CheckIn["status"], at = `${date}T15:00:00.000Z`, note = ""): CheckIn {
  return { id, patientId: "p-1", planId: "pl-1", mealId: "ml-1", mealName: "Almoço", date, status, note, at };
}

describe("adesão com a virada do dia em São Paulo", () => {
  const checkIns = [
    checkIn("c1", "2026-11-29", "segui"),
    checkIn("c2", "2026-11-30", "parcial"),
    checkIn("c3", "2026-11-30", "nao"),
    checkIn("c4", "2026-12-01", "segui"),
    checkIn("c5", "2026-12-02", "segui"),
  ];

  it("conta desde o dia da publicação, só refeições depois do horário dela e, hoje, só as que já passaram", () => {
    const a = adherence({ checkIns, firstPublishedAt: publishedAt, mealTimesOf: () => ["08:00", "12:30", "19:30"], hasDietOn: () => true, days: 7, now, tz: TZ });
    expect(a.since).toBe("2026-11-29");
    expect(a.totalDays).toBe(3);
    // 29/11: 12:30 e 19:30; 30/11: 3; 01/12 (hoje, 23:30): 3.
    expect(a.expected).toBe(8);
    // O check-in de 02/12 ainda é "amanhã" em São Paulo.
    expect(a.checkIns).toBe(4);
    expect(a.daysWithCheckIn).toBe(3);
    expect(a.followedPct).toBeCloseTo(62.5);
    expect(a.coverage).toBeCloseTo(50);
  });

  it("sem publicação não há refeições previstas", () => {
    const a = adherence({ checkIns: [], firstPublishedAt: null, mealTimesOf: () => [], hasDietOn: () => true, days: 7, now, tz: TZ });
    expect(a).toMatchObject({ since: "2026-11-25", totalDays: 7, expected: 0, coverage: null, followedPct: null });
  });

  it("com dietas por dia: previstas só nos dias com dieta; dia sem dieta conta só se tiver registro", () => {
    // 29/11 é domingo, 30/11 segunda e 01/12 terça. Domingo sem dieta.
    const hasDietOn = (date: string) => date !== "2026-11-29";
    const mealTimesOf = (date: string) => (date === "2026-11-30" ? ["08:00", "12:30"] : hasDietOn(date) ? ["12:30"] : []);
    const input = { firstPublishedAt: publishedAt, mealTimesOf, hasDietOn, days: 7, now, tz: TZ };
    expect(adherence({ ...input, checkIns: [] })).toMatchObject({ expected: 3, totalDays: 2, daysWithCheckIn: 0, sinceFirstPlan: true });
    expect(adherence({ ...input, checkIns: [checkIn("c1", "2026-11-29", "segui")] })).toMatchObject({ totalDays: 3, daysWithCheckIn: 1 });
    expect(adherence({ ...input, firstPublishedAt: "2026-10-01T12:00:00.000Z", checkIns: [] }).sinceFirstPlan).toBe(false);
  });

  it("primeira publicação e observação recente", () => {
    expect(firstPublishedAt([{ publishedAt: null }, { publishedAt: publishedAt }, { publishedAt: "2026-10-01T12:00:00.000Z" }])).toBe("2026-10-01T12:00:00.000Z");
    const notes = [checkIn("n1", "2026-11-20", "segui", "2026-11-20T15:00:00.000Z", "antiga"), checkIn("n2", "2026-11-30", "nao", "2026-11-30T15:00:00.000Z", "Não deu tempo")];
    expect(recentNote(notes, 3, now, TZ)?.id).toBe("n2");
    expect(recentNote(notes.slice(0, 1), 3, now, TZ)).toBeNull();
  });
});

describe("dayStatus", () => {
  const day = (date: string, statuses: CheckIn["status"][]) =>
    dayStatus({ date, checkIns: statuses.map((s) => ({ status: s })), firstPublishedAt: publishedAt, now, tz: TZ });

  it("futuro, antes da publicação e sem registro", () => {
    expect(day("2026-12-02", [])).toBe("future");
    expect(day("2026-11-28", [])).toBe("before");
    expect(day("2026-11-30", [])).toBe("empty");
  });

  it("dia sem dieta é neutro, menos quando tem registro", () => {
    const off = (date: string, statuses: CheckIn["status"][]) =>
      dayStatus({ date, checkIns: statuses.map((status) => ({ status })), firstPublishedAt: publishedAt, hasDiet: false, now, tz: TZ });
    expect(off("2026-11-30", [])).toBe("off");
    expect(off("2026-11-28", [])).toBe("before");
    expect(off("2026-12-02", [])).toBe("future");
    expect(off("2026-11-30", ["segui"])).toBe("ok");
  });

  it("seguiu, em parte e não seguiu", () => {
    expect(day("2026-11-30", ["segui", "segui"])).toBe("ok");
    expect(day("2026-11-30", ["segui", "nao"])).toBe("part");
    expect(day("2026-11-30", ["parcial"])).toBe("part");
    expect(day("2026-11-30", ["nao", "parcial"])).toBe("miss");
  });
});

describe("lista de atenção", () => {
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString();
  const input = (name: string, values: Partial<AttentionInput<string>>): AttentionInput<string> => ({
    patient: name,
    active: true,
    current: null,
    lastCheckInAt: null,
    adherence7: adherenceOf(),
    firstPublishedAt: null,
    invite: null,
    ...values,
  });
  const opened = { publishedAt: daysAgo(10), firstOpenedAt: daysAgo(9) };

  it("um motivo por paciente, na ordem dos motivos", () => {
    const list = attentionList(
      [
        input("convite", { invite: { status: "pendente", sentAt: daysAgo(2) } }),
        input("expirado", { invite: { status: "expirado", sentAt: daysAgo(40) } }),
        input("nao-lido", { current: { publishedAt: daysAgo(4), firstOpenedAt: null } }),
        input("seguidas", { current: opened, lastCheckInAt: daysAgo(0), firstPublishedAt: daysAgo(10), adherence7: adherenceOf({ coverage: 80, followedPct: 30 }) }),
        input("registro", { current: opened, lastCheckInAt: daysAgo(1), firstPublishedAt: daysAgo(10), adherence7: adherenceOf({ coverage: 20, followedPct: 90 }) }),
        input("sumido", { current: opened, lastCheckInAt: daysAgo(5) }),
        input("inativo", { active: false, current: opened, lastCheckInAt: daysAgo(20) }),
        input("em-dia", { current: opened, lastCheckInAt: daysAgo(0), firstPublishedAt: daysAgo(10), adherence7: adherenceOf({ coverage: 90, followedPct: 90 }) }),
      ],
      { inactivityDays: 3, now, tz: TZ },
    );
    expect(list.map((e) => [e.patient, e.reason, e.value])).toEqual([
      ["sumido", "sem-checkin", 5],
      ["registro", "pouco-registro", 20],
      ["seguidas", "adesao-baixa", 30],
      ["nao-lido", "nao-lido", 4],
      ["convite", "convite-pendente", 2],
      ["expirado", "convite-expirado", 40],
    ]);
  });
});

describe("sem check-in com dias sem dieta", () => {
  it("só os dias com dieta contam para o limite", () => {
    const entry = (hasDietOn?: (date: string) => boolean): AttentionInput<string> => ({
      patient: "x",
      active: true,
      current: { publishedAt: "2026-11-01T12:00:00.000Z", firstOpenedAt: "2026-11-01T13:00:00.000Z" },
      lastCheckInAt: "2026-11-28T15:00:00.000Z",
      adherence7: adherenceOf(),
      firstPublishedAt: null,
      hasDietOn,
      invite: null,
    });
    const options = { inactivityDays: 3, now, tz: TZ };
    // De 29/11 (domingo) a 01/12: três dias corridos, dois com dieta.
    expect(attentionList([entry()], options)).toMatchObject([{ reason: "sem-checkin", value: 3 }]);
    expect(attentionList([entry((d) => d !== "2026-11-29")], options)).toEqual([]);
  });
});

describe("atividade de hoje", () => {
  it("check-ins e leituras do dia em São Paulo, mais recentes primeiro", () => {
    const patients = new Map([["p-1", "Marina"]]);
    const list = todayActivity({
      checkIns: [checkIn("c1", "2026-12-01", "segui", "2026-12-01T15:00:00.000Z"), checkIn("c2", "2026-11-30", "segui")],
      plans: [{ patientId: "p-1", firstOpenedAt: "2026-12-02T01:00:00.000Z" }],
      patients,
      now,
      tz: TZ,
    });
    expect(list.map((e) => e.kind)).toEqual(["leitura", "checkin"]);
  });
});
