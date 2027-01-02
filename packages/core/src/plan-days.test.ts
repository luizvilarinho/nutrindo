import { describe, expect, it } from "vitest";
import { weekdayIndex } from "./dates";
import { contentOf, dayForDate, mealsForDate, mealsOfDay, nextDietDate, pastMealIds, planDays, planEnd, uncoveredWeekdays, weekdaysText, withContent } from "./plan-days";
import { meal, plan } from "./test-fixtures";

const single = plan([meal("ml-1", []), meal("ml-2", [])]);
const cycle = plan([{ ...meal("p", []), dayId: "a" }, { ...meal("c", []), dayId: "b" }], {
  days: [
    { id: "a", name: "Proteica", weekdays: [0, 1, 3, 4] },
    { id: "b", name: "Carboidrato", weekdays: [2, 5] },
  ],
});
// 30/11/2026 é segunda.
const MONDAY = "2026-11-30";
const WEDNESDAY = "2026-12-02";
const SATURDAY = "2026-12-05";
const SUNDAY = "2026-12-06";

describe("dieta única", () => {
  it("vale todos os dias e o documento fica igual ao de sempre", () => {
    expect(planDays(single)).toEqual([{ id: null, name: "", weekdays: [0, 1, 2, 3, 4, 5, 6] }]);
    expect(planDays({ days: [{ id: "a", name: "Leve", weekdays: [] }, { id: "b", name: " ", weekdays: [] }] }).map((d) => d.name)).toEqual(["Leve", "Dieta 2"]);
    expect(mealsForDate(single, SUNDAY)).toHaveLength(2);
    expect(mealsOfDay(single, null)).toHaveLength(2);
    expect(nextDietDate(single, SATURDAY)).toBe(SUNDAY);
    expect(uncoveredWeekdays(single)).toEqual([]);
    expect(contentOf(single)).not.toHaveProperty("days");
  });
});

describe("suplementação no documento", () => {
  it("vazia não entra; trocar o documento tira o que não veio", () => {
    const full = { ...cycle, supplements: "Creatina 3 g" };
    expect(contentOf(full).supplements).toBe("Creatina 3 g");
    expect(contentOf({ ...full, supplements: " \n" })).not.toHaveProperty("supplements");
    expect(contentOf(withContent(full, contentOf(single)))).toEqual(contentOf(single));
  });
});

describe("dias anteriores que aceitam registro", () => {
  const tz = "America/Sao_Paulo";
  const old = plan([meal("a", []), meal("b", [])], { status: "arquivado", publishedAt: "2026-11-20T12:00:00Z", archivedAt: "2026-12-02T15:00:00Z" });
  const edited = plan([meal("a", []), meal("new", [])], { status: "publicado", publishedAt: "2026-12-02T15:00:00Z" });

  it("antes da edição, só as refeições que já estavam no plano daquele dia", () => {
    expect(pastMealIds([edited, old], "2026-12-01", tz)).toEqual(["a"]);
    expect(pastMealIds([edited, old], "2026-12-02", tz)).toEqual(["a", "new"]);
    expect(pastMealIds([edited, old], "2026-11-19", tz)).toEqual([]);
    expect(pastMealIds([edited], "2026-12-01", tz)).toEqual([]);
  });

  it("dias sem plano no ar não aceitam; sem vigente, nenhum dia", () => {
    expect(pastMealIds([edited, { ...old, archivedAt: "2026-11-30T15:00:00Z" }], "2026-12-01", tz)).toEqual([]);
    expect(pastMealIds([old], "2026-12-01", tz)).toEqual([]);
  });

  it("vale a dieta que o dia tinha na versão antiga", () => {
    const before = { ...cycle, status: "arquivado" as const, publishedAt: old.publishedAt, archivedAt: "2026-12-03T15:00:00Z" };
    const now = { ...cycle, status: "publicado" as const, publishedAt: "2026-12-03T15:00:00Z", days: [{ ...cycle.days![0]!, weekdays: [0, 2] }, { ...cycle.days![1]!, weekdays: [1, 5] }] };
    // Segunda segue com "p"; quarta passou de "c" para "p": registrar "p" na quarta contaria uma refeição que não existia.
    expect(pastMealIds([now, before], MONDAY, tz)).toEqual(["p"]);
    expect(pastMealIds([now, before], WEDNESDAY, tz)).toEqual([]);
  });
});

describe("dietas por dia", () => {
  it("segunda é 0 e domingo é 6", () => {
    expect([MONDAY, WEDNESDAY, SATURDAY, SUNDAY].map(weekdayIndex)).toEqual([0, 2, 5, 6]);
  });

  it("escolhe a dieta pela data; domingo não tem", () => {
    expect(dayForDate(cycle, MONDAY)?.name).toBe("Proteica");
    expect(mealsForDate(cycle, WEDNESDAY).map((m) => m.id)).toEqual(["c"]);
    expect(dayForDate(cycle, SUNDAY)).toBeNull();
    expect(mealsForDate(cycle, SUNDAY)).toEqual([]);
    expect(nextDietDate(cycle, SATURDAY)).toBe("2026-12-07");
    expect(uncoveredWeekdays(cycle)).toEqual([6]);
    expect(contentOf(cycle).days).toHaveLength(2);
  });

  it("sem nenhum dia marcado não há próxima data", () => {
    expect(nextDietDate({ days: cycle.days!.map((d) => ({ ...d, weekdays: [] })) }, MONDAY)).toBeNull();
  });
});

describe("textos e fim do plano", () => {
  it("dias da semana por extenso e abreviados", () => {
    expect(weekdaysText([], "longo")).toBe("");
    expect(weekdaysText([2], "longo")).toBe("quarta");
    expect(weekdaysText([5, 2], "longo")).toBe("quarta e sábado");
    expect(weekdaysText([4, 0, 1, 3], "curto")).toBe("seg, ter, qui e sex");
    expect(weekdaysText([0, 1, 2, 3, 4, 5, 6], "curto")).toBe("todos os dias");
  });

  it("aviso a partir de 7 dias antes, e continua depois do fim", () => {
    expect(planEnd(null, MONDAY)).toBeNull();
    expect(planEnd("2026-12-08", MONDAY)).toBeNull();
    expect(planEnd("2026-12-07", MONDAY)).toEqual({ state: "soon", daysLeft: 7 });
    expect(planEnd(MONDAY, MONDAY)).toEqual({ state: "today", daysLeft: 0 });
    expect(planEnd("2026-11-29", MONDAY)).toEqual({ state: "ended", daysLeft: -1 });
  });
});
