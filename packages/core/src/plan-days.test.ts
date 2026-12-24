import { describe, expect, it } from "vitest";
import { weekdayIndex } from "./dates";
import { contentOf, dayForDate, mealsForDate, mealsOfDay, nextDietDate, planDays, planEnd, uncoveredWeekdays, weekdaysText } from "./plan-days";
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
