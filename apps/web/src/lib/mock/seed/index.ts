import type { CheckIn, MockDb, Plan } from "../types";
import { applyMarinaToday, buildCheckIns } from "./checkins";
import { buildOwnFoods, buildTacoFoods } from "./foods";
import { NUTRITIONIST, SETTINGS, buildPatients } from "./patients";
import { buildPlansFor } from "./plans";
import { SEED, makeClock, mulberry32, resetSeedIds } from "./random";
import { buildTemplates, makeBuilders } from "./templates";

export type SeedKind = "demo" | "vazio";

/**
 * Dados da demonstração, relativos a hoje e determinísticos (mesma semente).
 * `vazio`: só nutricionista, configurações e catálogo TACO.
 */
export function createSeed(kind: SeedKind, now: Date = new Date()): MockDb {
  resetSeedIds();
  const clock = makeClock(now);
  const rand = mulberry32(SEED);
  const tacoFoods = buildTacoFoods();

  if (kind === "vazio") {
    return {
      version: 1,
      session: { role: "nutricionista" },
      nutritionist: { ...NUTRITIONIST },
      settings: { ...SETTINGS },
      patients: [],
      foods: tacoFoods,
      plans: [],
      templates: [],
      checkIns: [],
      exports: [],
    };
  }

  const foods = [...tacoFoods, ...buildOwnFoods(clock.at(60, "10:00"))];
  const foodMap = new Map(foods.map((f) => [f.id, f]));
  const b = makeBuilders(foods);
  const templates = buildTemplates(b, (d) => clock.at(d, "15:00"));
  const seedPatients = buildPatients(clock, rand);

  const plans: Plan[] = [];
  let checkIns: CheckIn[] = [];
  for (const { patient, scenario } of seedPatients) {
    const mine = buildPlansFor(patient, scenario, { b, templates, foods: foodMap, clock });
    plans.push(...mine);
    checkIns.push(...buildCheckIns(patient.id, mine, scenario, clock, rand));
    if (patient.id === "p-marina") {
      const current = mine.find((p) => p.status === "publicado");
      if (current) checkIns = applyMarinaToday(checkIns, current, clock);
    }
  }

  return {
    version: 1,
    session: null,
    nutritionist: { ...NUTRITIONIST },
    settings: { ...SETTINGS },
    patients: seedPatients.map((s) => s.patient),
    foods,
    plans,
    templates,
    checkIns,
    exports: [],
  };
}
