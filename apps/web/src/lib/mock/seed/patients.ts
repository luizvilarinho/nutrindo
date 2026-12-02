import type { Anamnesis, Assessment, Consent, Invite, Nutritionist, Patient, PatientGoal, Settings, Sex } from "../types";
import { bmrKcal, energyPlan } from "../../nutrition";
import { normalize } from "../../food-search";
import { TERMS_VERSION } from "../../terms";
import { pick, sid, type SeedClock } from "./random";
import type { PlanScenario } from "./plans";

export const NUTRITIONIST: Nutritionist = {
  name: "Ana Ribeiro",
  email: "ana.ribeiro@exemplo.com",
  phone: "11987654321",
  crnRegion: 3,
  crnNumber: "12345",
};

export const SETTINGS: Settings = { inactivityDays: 3, showNumbersByDefault: true };

export type SeedPatient = { patient: Patient; scenario: PlanScenario };

type Base = {
  key: string;
  name: string;
  age: number;
  sex: Sex;
  objective: string;
  remoteCare?: boolean;
  createdDaysAgo: number;
  email?: string | null;
  phone?: string | null;
  invite?: "aceito" | "pendente" | "expirado" | "revogado" | null;
  inviteDaysAgo?: number;
  active?: boolean;
  hasPassword?: boolean;
};

function emailFor(name: string): string {
  const parts = normalize(name).split(" ");
  return `${parts[0]}.${parts[parts.length - 1]}@exemplo.com`;
}

function makePatient(base: Base, clock: SeedClock, rand: () => number): Patient {
  const id = `p-${base.key}`;
  const inviteStatus = base.invite === undefined ? "aceito" : base.invite;
  const inviteDays = base.inviteDaysAgo ?? base.createdDaysAgo;
  const invite: Invite | null = inviteStatus
    ? {
        token: `convite-${base.key}`,
        status: inviteStatus,
        channel: "email",
        sentAt: clock.at(inviteDays, "09:30"),
        acceptedAt: inviteStatus === "aceito" ? clock.at(inviteDays, "19:10") : undefined,
      }
    : null;
  const consents: Consent[] =
    inviteStatus === "aceito"
      ? [
          { kind: "lgpd", version: TERMS_VERSION, acceptedAt: clock.at(inviteDays, "19:10") },
          ...(base.remoteCare ? [{ kind: "tcle" as const, version: TERMS_VERSION, acceptedAt: clock.at(inviteDays, "19:11") }] : []),
        ]
      : [];
  const phone =
    base.phone === undefined
      ? `11${9}${String(Math.floor(rand() * 90000000) + 10000000)}`
      : base.phone;
  return {
    id,
    name: base.name,
    email: base.email === undefined ? emailFor(base.name) : base.email,
    phone,
    birthDate: clock.date(Math.round(base.age * 365.25) + 20 + Math.floor(rand() * 300)),
    sex: base.sex,
    objective: base.objective,
    remoteCare: base.remoteCare ?? false,
    active: base.active ?? true,
    hideNumbers: false,
    hasPassword: base.hasPassword ?? false,
    createdAt: clock.at(base.createdDaysAgo, "14:00"),
    invite,
    consents,
    anamnesis: null,
    assessments: [],
    goals: [],
  };
}

function manualGoal(patient: Patient, createdAt: string, kcal: number, p: number, c: number, f: number, fiber: number | null): PatientGoal {
  return {
    id: sid("goal"),
    patientId: patient.id,
    createdAt,
    kcal,
    proteinG: p,
    carbsG: c,
    fatG: f,
    fiberG: fiber,
    macroInputMode: "g",
    referenceWeightKg: null,
    source: "manual",
  };
}

/** Meta manual aproximada a partir das kcal (25% P, 50% C, 25% G). */
function splitGoal(patient: Patient, createdAt: string, kcal: number): PatientGoal {
  return manualGoal(patient, createdAt, kcal, Math.round((kcal * 0.25) / 4), Math.round((kcal * 0.5) / 4), Math.round((kcal * 0.25) / 9), 25);
}

function assessments(clock: SeedClock, rows: [daysAgo: number, weight: number, height: number][]): Assessment[] {
  return rows.map(([d, w, h]) => ({ id: sid("av"), date: clock.date(d), weightKg: w, heightM: h }));
}

function anamnesis(updatedAt: string, a: Omit<Anamnesis, "updatedAt">): Anamnesis {
  return { ...a, updatedAt };
}

const TEMPLATE_KCAL = [1600, 2800, 1800, 2000];
const TEMPLATE_TITLES = ["Plano de emagrecimento", "Plano de hipertrofia", "Plano sem lactose", "Plano vegetariano"];

function namedPatients(clock: SeedClock, rand: () => number): SeedPatient[] {
  const out: SeedPatient[] = [];
  const add = (base: Base, scenario: PlanScenario, extra?: (p: Patient) => void) => {
    const patient = makePatient(base, clock, rand);
    extra?.(patient);
    out.push({ patient, scenario });
  };

  add(
    { key: "marina", name: "Marina Costa", age: 34, sex: "F", objective: "Emagrecimento", remoteCare: true, createdDaysAgo: 265, phone: "11998761234", hasPassword: true },
    {
      archived: [{ source: "marina-out", title: "Plano de outubro", publishedDaysAgo: 45, archivedDaysAgo: 13 }],
      current: { source: "marina-nov", title: "Plano de novembro", publishedDaysAgo: 13, openedAt: clock.at(13, "20:14") },
      draft: { source: "marina-dez", title: "Plano de dezembro", editedAt: clock.at(0) },
      adherence: 0.7,
      checkinRate: 0.92,
    },
    (p) => {
      p.assessments = assessments(clock, [[6, 72.4, 1.65], [44, 74.1, 1.65], [72, 75.8, 1.65], [108, 77.0, 1.65]]);
      p.anamnesis = anamnesis(clock.at(6, "11:00"), {
        objectives: "Perder peso com mais disposição no dia a dia.",
        routine: "Trabalha das 9h às 18h, almoça perto do escritório.",
        physicalActivity: "Musculação 3 vezes por semana, à noite.",
        preferences: "Gosta de frutas e de refeições rápidas.",
        aversions: "Jiló, fígado.",
        restrictions: "Nenhuma alergia relatada.",
        professionalNotes: "Prefere jantar leve e simples. Rever o lanche da tarde nos dias de treino.",
      });
      const weight = 74.1;
      const bmr = bmrKcal("mifflin", { sex: "F", weightKg: weight, heightM: 1.65, ageYears: 34 });
      const { teeKcal, suggestedKcal } = energyPlan(bmr, 1.55, -600);
      p.goals = [
        manualGoal(p, clock.at(108, "11:00"), 1800, 110, 220, 55, 25),
        {
          id: sid("goal"),
          patientId: p.id,
          createdAt: clock.at(15, "11:00"),
          kcal: 1600,
          proteinG: 120,
          carbsG: 180,
          fatG: 45,
          fiberG: 25,
          macroInputMode: "pct",
          referenceWeightKg: weight,
          source: "formula",
          formula: {
            method: "mifflin",
            assessmentId: p.assessments[1].id,
            assessmentDate: p.assessments[1].date,
            weightKg: weight,
            heightM: 1.65,
            ageYears: 34,
            sex: "F",
            activityFactor: 1.55,
            adjustmentKcal: -600,
            bmrKcal: bmr,
            teeKcal,
            suggestedKcal,
          },
        },
      ];
    },
  );

  add(
    { key: "lucas", name: "Lucas Ferreira", age: 27, sex: "M", objective: "Hipertrofia", createdDaysAgo: 180 },
    {
      current: { source: "lucas", title: "Plano de hipertrofia", publishedDaysAgo: 20, openedAt: clock.at(20, "21:02") },
      draft: { source: "lucas-draft", title: "Hipertrofia — ajuste de dezembro", editedAt: clock.at(10, "16:20") },
      adherence: 0.64,
      checkinRate: 0.85,
    },
    (p) => {
      p.assessments = assessments(clock, [[3, 78.2, 1.8], [40, 76.9, 1.8]]);
      p.goals = [manualGoal(p, clock.at(40, "10:00"), 2800, 160, 350, 80, 30), manualGoal(p, clock.at(3, "10:00"), 2900, 170, 360, 82, 30)];
    },
  );

  add(
    { key: "carla", name: "Carla Lima", age: 41, sex: "F", objective: "Controle glicêmico", remoteCare: true, createdDaysAgo: 150 },
    { current: { source: 0, title: "Plano de controle glicêmico", publishedDaysAgo: 25, openedAt: clock.at(25, "18:40") }, adherence: 0.38, checkinRate: 0.8 },
    (p) => {
      p.assessments = assessments(clock, [[25, 81.3, 1.62]]);
      p.goals = [splitGoal(p, clock.at(26, "10:00"), 1600)];
    },
  );

  add(
    { key: "joao", name: "João Souza", age: 52, sex: "M", objective: "Hipertensão", createdDaysAgo: 200 },
    { current: { source: 2, title: "Plano com menos sódio", publishedDaysAgo: 30, openedAt: clock.at(30, "12:15") }, adherence: 0.7, checkinRate: 0.75, lastCheckInDaysAgo: 5 },
    (p) => {
      p.assessments = assessments(clock, [[30, 88.0, 1.74]]);
      p.goals = [splitGoal(p, clock.at(31, "10:00"), 1800)];
    },
  );

  add(
    { key: "rafael", name: "Rafael Mendes", age: 30, sex: "M", objective: "Performance", createdDaysAgo: 20 },
    { current: { source: 1, title: "Plano de performance", publishedDaysAgo: 3, openedAt: null }, checkinRate: 0 },
    (p) => {
      p.assessments = assessments(clock, [[4, 80, 1.8]]);
      p.goals = [splitGoal(p, clock.at(4, "10:00"), 2800)];
    },
  );

  add(
    { key: "helena", name: "Helena Prado", age: 38, sex: "F", objective: "Intolerância à lactose", createdDaysAgo: 120 },
    {
      archived: [{ source: 2, title: "Plano sem lactose", publishedDaysAgo: 40, archivedDaysAgo: 1 }],
      current: { source: 2, title: "Plano sem lactose — revisão", publishedDaysAgo: 1, openedAt: clock.at(0, "07:30") < clock.now.toISOString() ? clock.at(0, "07:30") : clock.at(0) },
      draft: { source: "helena-draft", title: "Plano sem lactose com lanches novos", editedAt: clock.at(0) },
      adherence: 0.85,
      checkinRate: 0.85,
    },
    (p) => {
      p.assessments = assessments(clock, [[2, 63.5, 1.68], [41, 64.8, 1.68]]);
      p.goals = [splitGoal(p, clock.at(42, "10:00"), 1800)];
    },
  );

  add({ key: "beatriz", name: "Beatriz Tavares", age: 23, sex: "F", objective: "Reeducação alimentar", remoteCare: true, createdDaysAgo: 7, invite: "pendente", inviteDaysAgo: 7 }, {});

  add(
    { key: "paulo", name: "Paulo Azevedo", age: 45, sex: "M", objective: "Emagrecimento", createdDaysAgo: 160 },
    { current: { source: 0, title: "Plano de emagrecimento", publishedDaysAgo: 35, openedAt: clock.at(35, "19:00") }, adherence: 0.6, checkinRate: 0.7, lastCheckInDaysAgo: 4 },
    (p) => {
      p.assessments = assessments(clock, [[35, 96.4, 1.78]]);
      p.goals = [splitGoal(p, clock.at(36, "10:00"), 1900)];
    },
  );

  add({ key: "tiago", name: "Tiago Nunes", age: 29, sex: "M", objective: "Ganho de massa", createdDaysAgo: 12, inviteDaysAgo: 11 }, {}, (p) => {
    p.assessments = assessments(clock, [[11, 70.2, 1.77]]);
  });

  add(
    {
      key: "fernanda",
      name: "Fernanda Oliveira de Albuquerque Cavalcanti",
      age: 36,
      sex: "F",
      objective: "Reeducação alimentar e melhora do sono após cirurgia bariátrica",
      remoteCare: true,
      createdDaysAgo: 90,
    },
    { current: { source: 3, title: "Plano vegetariano pós-bariátrica com refeições fracionadas", publishedDaysAgo: 15, openedAt: clock.at(15, "08:05") }, adherence: 0.75, checkinRate: 0.8 },
    (p) => {
      p.assessments = assessments(clock, [[15, 70.8, 1.6]]);
      p.goals = [splitGoal(p, clock.at(16, "10:00"), 2000)];
    },
  );

  add(
    { key: "gustavo", name: "Gustavo Ramos", age: 60, sex: "M", objective: "Controle do colesterol", createdDaysAgo: 400, active: false },
    { current: { source: 0, title: "Plano para o colesterol", publishedDaysAgo: 120, openedAt: clock.at(119, "10:00") }, lastCheckInDaysAgo: 90 },
  );

  add({ key: "juliana", name: "Juliana Martins", age: 31, sex: "F", objective: "Gestação", createdDaysAgo: 20, invite: "expirado", inviteDaysAgo: 20 }, {});

  add({ key: "pedro", name: "Pedro Henrique Alves", age: 40, sex: "M", objective: "Emagrecimento", createdDaysAgo: 5, email: null, invite: null }, {});

  add({ key: "camila", name: "Camila Rocha", age: 27, sex: "F", objective: "Alimentação vegetariana", createdDaysAgo: 2, invite: "pendente", inviteDaysAgo: 2 }, {});

  add({ key: "rodrigo", name: "Rodrigo Pires", age: 48, sex: "M", objective: "Diabetes tipo 2", remoteCare: true, createdDaysAgo: 30, invite: "revogado", inviteDaysAgo: 30 }, {});

  return out;
}

const FIRST_F = ["Ana", "Bruna", "Larissa", "Patrícia", "Renata", "Sofia", "Aline", "Vanessa", "Débora", "Luana", "Gabriela", "Mariana", "Priscila", "Tatiane", "Isabela", "Natália", "Letícia"];
const FIRST_M = ["André", "Bruno", "Carlos", "Diego", "Eduardo", "Felipe", "Gabriel", "Henrique", "Igor", "Leonardo", "Marcelo", "Ricardo", "Rodrigo", "Thiago", "Vinícius", "Daniel", "Fábio"];
const LAST = ["Silva", "Santos", "Oliveira", "Souza", "Pereira", "Rodrigues", "Almeida", "Nascimento", "Lopes", "Barbosa", "Gomes", "Ribeiro", "Carvalho", "Teixeira", "Moreira", "Cardoso", "Rocha", "Dias", "Correia", "Mendes", "Freitas", "Araújo", "Castro", "Moraes"];
const OBJECTIVES = ["Emagrecimento", "Hipertrofia", "Reeducação alimentar", "Controle glicêmico", "Saúde intestinal", "Performance esportiva", "Hipertensão", "Gestação", "Colesterol alto", "Ganho de massa"];

/** 33 pacientes gerados, completando 48 (46 ativos, 2 inativos). */
function generatedPatients(clock: SeedClock, rand: () => number): SeedPatient[] {
  const out: SeedPatient[] = [];
  const used = new Set<string>();
  for (let g = 1; g <= 33; g++) {
    const sex: Sex = rand() < 0.55 ? "F" : "M";
    let name = "";
    do {
      name = `${pick(rand, sex === "F" ? FIRST_F : FIRST_M)} ${pick(rand, LAST)}`;
    } while (used.has(name));
    used.add(name);
    const createdDaysAgo = g <= 2 ? g * 4 : 30 + Math.floor(rand() * 300);
    const patient = makePatient(
      {
        key: `g${String(g).padStart(2, "0")}`,
        name,
        age: 20 + Math.floor(rand() * 45),
        sex,
        objective: pick(rand, OBJECTIVES),
        remoteCare: rand() < 0.4,
        createdDaysAgo,
        active: g !== 17,
      },
      clock,
      rand,
    );
    const tpl = Math.floor(rand() * 4);
    patient.assessments = assessments(clock, [[Math.min(createdDaysAgo, 10 + Math.floor(rand() * 40)), Math.round((55 + rand() * 45) * 10) / 10, Math.round((1.55 + rand() * 0.35) * 100) / 100]]);
    patient.goals = [splitGoal(patient, clock.at(Math.min(createdDaysAgo, 60), "10:00"), TEMPLATE_KCAL[tpl])];

    let scenario: PlanScenario = {};
    const roll = rand();
    if (g === 5) {
      scenario = { draft: { source: tpl, title: TEMPLATE_TITLES[tpl], editedAt: clock.at(2, "15:30") } };
    } else if (g <= 2 || roll < 0.25) {
      scenario = {};
    } else {
      const publishedDaysAgo = 5 + Math.floor(rand() * 40);
      scenario = {
        current: { source: tpl, title: TEMPLATE_TITLES[tpl], publishedDaysAgo, openedAt: clock.at(publishedDaysAgo, "20:30") },
        adherence: 0.6 + rand() * 0.3,
        checkinRate: 0.6 + rand() * 0.3,
        lastCheckInDaysAgo: g === 3 || g === 12 || g === 21 ? 3 + (g % 4) : g === 17 ? 60 : undefined,
      };
      if (g === 9) scenario.draft = { source: (tpl + 1) % 4, title: "Nova versão do plano", editedAt: clock.at(1, "11:00") };
      // Registra pouco (cerca de 1 refeição em 4), mas em dia: cai em "Pouco registro" na lista de atenção.
      if (g === 4) scenario.checkinRate = 0.25;
    }
    out.push({ patient, scenario });
  }
  return out;
}

export function buildPatients(clock: SeedClock, rand: () => number): SeedPatient[] {
  return [...namedPatients(clock, rand), ...generatedPatients(clock, rand)];
}
