// Cenário de demonstração do seed de desenvolvimento, sem banco: recebe os alimentos da TACO
// (com ids reais) e devolve tudo em tipos do domínio. run-dev.ts grava no banco.
import type { CheckIn, Food, Plan, Template } from "@nutrindo/core";
import { buildOwnFoods, buildTemplates, makeBuilders, type OwnFoodKey } from "./catalog";
import { buildCare, type DevCare } from "./care";
import { applyMarinaToday, buildCheckIns } from "./checkins";
import { buildPatients, type DevPatient, type NutriKey } from "./patients";
import { buildPlansFor } from "./plans";
import { localIdCounter, makeClock, mulberry32, SEED, type SeedIds } from "./random";

export type DevTemplate = Template & { nutritionistKey: NutriKey };
export type DevPlan = Plan & { nutritionistKey: NutriKey };
export type DevOwnFood = Food & { nutritionistKey: NutriKey };

export type DevScenario = {
  patients: DevPatient[];
  plans: DevPlan[];
  templates: DevTemplate[];
  ownFoods: DevOwnFood[];
  checkIns: CheckIn[];
  care: DevCare;
};

export type ScenarioInput = {
  now: Date;
  /** Alimentos da TACO por código (com as medidas de referência). */
  tacoFoods: Map<number, Food>;
  uuid: () => string;
  token: () => string;
};

export function generateDevScenario({ now, tacoFoods, uuid, token }: ScenarioInput): DevScenario {
  const ids: SeedIds = { uuid, token, local: localIdCounter() };
  const clock = makeClock(now);
  const rand = mulberry32(SEED);

  const own = buildOwnFoods(ids, clock.at(60, "10:00"));
  const foods = new Map<string, Food>([...tacoFoods.values(), ...Object.values(own)].map((f) => [f.id, f]));
  const b = makeBuilders(tacoFoods, own, ids.local);

  const mainTemplates = buildTemplates(b, ids, (d) => clock.at(d, "15:00"));
  const secondTemplate: Template = {
    id: ids.uuid(),
    kind: "refeicao", builtIn: false,
    name: "Café simples",
    description: "Para dias corridos",
    meals: [b.meal("Café da manhã", "07:30", [[53, 1], [461, 1], [222, 1]])],
    generalNotes: "",
    createdAt: clock.at(10, "15:00"),
  };

  const seedPatients = buildPatients({ clock, rand, ids });
  const plans: DevPlan[] = [];
  let checkIns: CheckIn[] = [];
  for (const { patient, scenario } of seedPatients) {
    const mine = buildPlansFor(patient, scenario, { b, templates: mainTemplates, foods, clock, ids });
    plans.push(...mine.map((p) => ({ ...p, nutritionistKey: patient.nutritionistKey })));
    checkIns.push(...buildCheckIns(patient.id, mine, scenario, { clock, rand, ids }));
    if (patient.accountKey === "marina") {
      const current = mine.find((p) => p.status === "publicado");
      if (current) checkIns = applyMarinaToday(checkIns, current, { clock, ids });
    }
  }

  const patients = seedPatients.map((s) => s.patient);
  return {
    patients,
    plans,
    templates: [
      ...mainTemplates.map((t) => ({ ...t, nutritionistKey: "nutri" as const })),
      { ...secondTemplate, nutritionistKey: "nutri2" },
    ],
    ownFoods: (Object.keys(own) as OwnFoodKey[]).map((k) => ({ ...own[k], nutritionistKey: "nutri" as const })),
    checkIns,
    care: buildCare(patients, { clock, ids }),
  };
}
