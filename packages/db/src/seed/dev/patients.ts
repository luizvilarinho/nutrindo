// Pacientes do seed de desenvolvimento (adaptado de apps/web/src/lib/mock/seed/patients.ts).
import {
  bmrKcal,
  energyPlan,
  normalize,
  TERMS_VERSION,
  type Anamnesis,
  type Assessment,
  type Consent,
  type PatientGoal,
  type Sex,
} from "@nutrindo/core";
import type { PlanScenario } from "./plans";
import { pick, type SeedClock, type SeedIds } from "./random";
import { DEMO_INVITE, DEV_USERS, type DevUserKey } from "./users";

export type NutriKey = "nutri" | "nutri2";

/** Validade do convite. */
export const INVITE_DAYS = 30;

export type DevInvite = {
  token: string;
  channel: "email" | "link";
  /** "Expirado" é um pendente com `expiresAt` no passado. */
  status: "pending" | "accepted" | "revoked";
  sentAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
};

export type DevPatient = {
  id: string;
  nutritionistKey: NutriKey;
  /** Conta vinculada (aceitou o convite). Nulo = paciente sem conta. */
  accountKey: DevUserKey | null;
  name: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  sex: Sex | null;
  objective: string;
  remoteCare: boolean;
  active: boolean;
  hideNumbers: boolean;
  createdAt: string;
  deactivatedAt: string | null;
  invite: DevInvite | null;
  /** Consentimentos do vínculo (só de quem tem conta: o titular é o usuário). */
  consents: Consent[];
  anamnesis: Anamnesis | null;
  assessments: Assessment[];
  /** Versões da meta, mais antiga primeiro. */
  goals: PatientGoal[];
};

export type SeedPatient = { patient: DevPatient; scenario: PlanScenario };

type Ctx = { clock: SeedClock; rand: () => number; ids: SeedIds };

type Base = {
  nutritionistKey?: NutriKey;
  account?: DevUserKey;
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
  inviteToken?: string;
  active?: boolean;
  /** Dias desde a desativação (pacientes inativos). */
  deactivatedDaysAgo?: number;
};

/** E-mail de paciente sem conta: domínio reservado (.test), nunca entregável. */
function emailFor(name: string): string {
  const parts = normalize(name).split(" ");
  return `${parts[0]}.${parts[parts.length - 1]}@exemplo.test`;
}

function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86400000).toISOString();
}

function makePatient(base: Base, { clock, rand, ids }: Ctx): DevPatient {
  const account = base.account ? DEV_USERS[base.account] : null;
  const inviteStatus = base.invite === undefined ? "aceito" : base.invite;
  const inviteDays = base.inviteDaysAgo ?? base.createdDaysAgo;
  const sentAt = clock.at(inviteDays, "09:30");
  const acceptedAt = inviteStatus === "aceito" ? clock.at(inviteDays, "19:10") : null;
  const invite: DevInvite | null = inviteStatus
    ? {
        token: base.inviteToken ?? ids.token(),
        channel: "email",
        status: inviteStatus === "aceito" ? "accepted" : inviteStatus === "revogado" ? "revoked" : "pending",
        sentAt,
        expiresAt: addDaysIso(sentAt, INVITE_DAYS),
        acceptedAt,
        revokedAt: inviteStatus === "revogado" ? clock.at(Math.max(0, inviteDays - 2), "10:00") : null,
      }
    : null;
  const consents: Consent[] =
    account && acceptedAt
      ? [
          { kind: "lgpd", version: TERMS_VERSION, acceptedAt },
          ...(base.remoteCare ? [{ kind: "tcle" as const, version: TERMS_VERSION, acceptedAt: clock.at(inviteDays, "19:11") }] : []),
        ]
      : [];
  const randomPhone = `119${String(Math.floor(rand() * 90000000) + 10000000)}`;
  const phone = account ? account.phone : base.phone === undefined ? randomPhone : base.phone;
  const active = base.active ?? true;
  return {
    id: ids.uuid(),
    nutritionistKey: base.nutritionistKey ?? "nutri",
    accountKey: base.account ?? null,
    name: base.name,
    email: account ? account.email : base.email === undefined ? emailFor(base.name) : base.email,
    phone,
    birthDate: clock.date(Math.round(base.age * 365.25) + 20 + Math.floor(rand() * 300)),
    sex: base.sex,
    objective: base.objective,
    remoteCare: base.remoteCare ?? false,
    active,
    hideNumbers: false,
    createdAt: clock.at(base.createdDaysAgo, "14:00"),
    deactivatedAt: active ? null : clock.at(base.deactivatedDaysAgo ?? 30, "10:00"),
    invite,
    consents,
    anamnesis: null,
    assessments: [],
    goals: [],
  };
}

function manualGoal(ids: SeedIds, patient: DevPatient, createdAt: string, kcal: number, p: number, c: number, f: number, fiber: number | null): PatientGoal {
  return {
    id: ids.uuid(),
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
function splitGoal(ids: SeedIds, patient: DevPatient, createdAt: string, kcal: number): PatientGoal {
  return manualGoal(ids, patient, createdAt, kcal, Math.round((kcal * 0.25) / 4), Math.round((kcal * 0.5) / 4), Math.round((kcal * 0.25) / 9), 25);
}

function assessments(ctx: Ctx, rows: [daysAgo: number, weight: number, height: number][]): Assessment[] {
  return rows.map(([d, w, h]) => ({ id: ctx.ids.uuid(), date: ctx.clock.date(d), weightKg: w, heightM: h }));
}

const TEMPLATE_KCAL = [1600, 2800, 1800, 2000] as const;
const TEMPLATE_TITLES = ["Plano de emagrecimento", "Plano de hipertrofia", "Plano sem lactose", "Plano vegetariano"] as const;

function namedPatients(ctx: Ctx): SeedPatient[] {
  const { clock, ids } = ctx;
  const out: SeedPatient[] = [];
  const add = (base: Base, scenario: PlanScenario, extra?: (p: DevPatient) => void) => {
    const patient = makePatient(base, ctx);
    extra?.(patient);
    out.push({ patient, scenario });
  };

  add(
    { account: "marina", name: "Marina Costa", age: 34, sex: "F", objective: "Emagrecimento", remoteCare: true, createdDaysAgo: 265 },
    {
      archived: [{ source: "marina-out", title: "Plano de outubro", publishedDaysAgo: 45, archivedDaysAgo: 13 }],
      current: { source: "marina-nov", title: "Plano de novembro", publishedDaysAgo: 13, openedAt: clock.at(13, "20:14"), endsInDays: 5 },
      draft: { source: "marina-dez", title: "Plano de dezembro", editedAt: clock.at(0) },
      adherence: 0.7,
      checkinRate: 0.92,
    },
    (p) => {
      p.assessments = assessments(ctx, [[6, 72.4, 1.65], [44, 74.1, 1.65], [72, 75.8, 1.65], [108, 77.0, 1.65]]);
      p.anamnesis = {
        objectives: "Perder peso com mais disposição no dia a dia.",
        routine: "Trabalha das 9h às 18h, almoça perto do escritório.",
        physicalActivity: "Musculação 3 vezes por semana, à noite.",
        preferences: "Gosta de frutas e de refeições rápidas.",
        aversions: "Jiló, fígado.",
        restrictions: "Nenhuma alergia relatada.",
        professionalNotes: "Prefere jantar leve e simples. Rever o lanche da tarde nos dias de treino.",
        updatedAt: clock.at(6, "11:00"),
      };
      const weight = 74.1;
      const reference = p.assessments[1]!;
      const bmr = bmrKcal("mifflin", { sex: "F", weightKg: weight, heightM: 1.65, ageYears: 34 });
      const { teeKcal, suggestedKcal } = energyPlan(bmr, 1.55, -600);
      p.goals = [
        manualGoal(ids, p, clock.at(108, "11:00"), 1800, 110, 220, 55, 25),
        {
          id: ids.uuid(),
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
            assessmentId: reference.id,
            assessmentDate: reference.date,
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
    { name: "Lucas Ferreira", age: 27, sex: "M", objective: "Hipertrofia", createdDaysAgo: 180 },
    {
      current: { source: "lucas", title: "Plano de hipertrofia", publishedDaysAgo: 20, openedAt: clock.at(20, "21:02") },
      draft: { source: "lucas-draft", title: "Hipertrofia — ajuste de dezembro", editedAt: clock.at(10, "16:20") },
      adherence: 0.64,
      checkinRate: 0.85,
    },
    (p) => {
      p.assessments = assessments(ctx, [[3, 78.2, 1.8], [40, 76.9, 1.8]]);
      p.goals = [manualGoal(ids, p, clock.at(40, "10:00"), 2800, 160, 350, 80, 30), manualGoal(ids, p, clock.at(3, "10:00"), 2900, 170, 360, 82, 30)];
    },
  );

  add(
    { name: "Carla Lima", age: 41, sex: "F", objective: "Controle glicêmico", remoteCare: true, createdDaysAgo: 150 },
    { current: { source: 0, title: "Plano de controle glicêmico", publishedDaysAgo: 25, openedAt: clock.at(25, "18:40") }, adherence: 0.38, checkinRate: 0.8 },
    (p) => {
      p.assessments = assessments(ctx, [[25, 81.3, 1.62]]);
      p.goals = [splitGoal(ids, p, clock.at(26, "10:00"), 1600)];
    },
  );

  add(
    { name: "João Souza", age: 52, sex: "M", objective: "Hipertensão", createdDaysAgo: 200 },
    { current: { source: 2, title: "Plano com menos sódio", publishedDaysAgo: 30, openedAt: clock.at(30, "12:15") }, adherence: 0.7, checkinRate: 0.75, lastCheckInDaysAgo: 5 },
    (p) => {
      p.assessments = assessments(ctx, [[30, 88.0, 1.74]]);
      p.goals = [splitGoal(ids, p, clock.at(31, "10:00"), 1800)];
    },
  );

  add(
    { account: "rafael", name: "Rafael Mendes", age: 30, sex: "M", objective: "Performance", createdDaysAgo: 20 },
    { current: { source: 1, title: "Plano de performance", publishedDaysAgo: 3, openedAt: null }, checkinRate: 0 },
    (p) => {
      p.assessments = assessments(ctx, [[4, 80, 1.8]]);
      p.goals = [splitGoal(ids, p, clock.at(4, "10:00"), 2800)];
    },
  );

  add(
    { name: "Helena Prado", age: 38, sex: "F", objective: "Intolerância à lactose", createdDaysAgo: 120 },
    {
      archived: [{ source: 2, title: "Plano sem lactose", publishedDaysAgo: 40, archivedDaysAgo: 1 }],
      current: {
        source: 2,
        title: "Plano sem lactose — revisão",
        publishedDaysAgo: 1,
        openedAt: clock.at(0, "07:30") < clock.now.toISOString() ? clock.at(0, "07:30") : clock.at(0),
      },
      draft: { source: "helena-draft", title: "Plano sem lactose com lanches novos", editedAt: clock.at(0) },
      adherence: 0.85,
      checkinRate: 0.85,
    },
    (p) => {
      p.assessments = assessments(ctx, [[2, 63.5, 1.68], [41, 64.8, 1.68]]);
      p.goals = [splitGoal(ids, p, clock.at(42, "10:00"), 1800)];
    },
  );

  add(
    {
      name: "Beatriz Tavares",
      age: 23,
      sex: "F",
      objective: "Reeducação alimentar",
      remoteCare: true,
      createdDaysAgo: 7,
      email: DEMO_INVITE.email,
      invite: "pendente",
      inviteDaysAgo: 7,
      inviteToken: DEMO_INVITE.token,
    },
    {},
  );

  add(
    { name: "Paulo Azevedo", age: 45, sex: "M", objective: "Emagrecimento", createdDaysAgo: 160 },
    { current: { source: 0, title: "Plano de emagrecimento", publishedDaysAgo: 35, openedAt: clock.at(35, "19:00") }, adherence: 0.6, checkinRate: 0.7, lastCheckInDaysAgo: 4 },
    (p) => {
      p.assessments = assessments(ctx, [[35, 96.4, 1.78]]);
      p.goals = [splitGoal(ids, p, clock.at(36, "10:00"), 1900)];
    },
  );

  add({ account: "tiago", name: "Tiago Nunes", age: 29, sex: "M", objective: "Ganho de massa", createdDaysAgo: 12, inviteDaysAgo: 11 }, {}, (p) => {
    p.assessments = assessments(ctx, [[11, 70.2, 1.77]]);
  });

  add(
    {
      name: "Fernanda Oliveira de Albuquerque Cavalcanti",
      age: 36,
      sex: "F",
      objective: "Reeducação alimentar e melhora do sono após cirurgia bariátrica",
      remoteCare: true,
      createdDaysAgo: 90,
    },
    {
      current: { source: 3, title: "Plano vegetariano pós-bariátrica com refeições fracionadas", publishedDaysAgo: 15, openedAt: clock.at(15, "08:05") },
      adherence: 0.75,
      checkinRate: 0.8,
    },
    (p) => {
      p.assessments = assessments(ctx, [[15, 70.8, 1.6]]);
      p.goals = [splitGoal(ids, p, clock.at(16, "10:00"), 2000)];
    },
  );

  add(
    { name: "Gustavo Ramos", age: 60, sex: "M", objective: "Controle do colesterol", createdDaysAgo: 400, active: false, deactivatedDaysAgo: 80 },
    { current: { source: 0, title: "Plano para o colesterol", publishedDaysAgo: 120, openedAt: clock.at(119, "10:00") }, lastCheckInDaysAgo: 90 },
  );

  // Convite enviado há 40 dias e não aceito: vencido (validade de 30 dias).
  add({ name: "Juliana Martins", age: 31, sex: "F", objective: "Gestação", createdDaysAgo: 40, invite: "expirado", inviteDaysAgo: 40 }, {});

  add({ name: "Pedro Henrique Alves", age: 40, sex: "M", objective: "Emagrecimento", createdDaysAgo: 5, email: null, invite: null }, {});

  add({ name: "Camila Rocha", age: 27, sex: "F", objective: "Alimentação vegetariana", createdDaysAgo: 2, invite: "pendente", inviteDaysAgo: 2 }, {});

  add({ name: "Rodrigo Pires", age: 48, sex: "M", objective: "Diabetes tipo 2", remoteCare: true, createdDaysAgo: 30, invite: "revogado", inviteDaysAgo: 30 }, {});

  return out;
}

const FIRST_F = ["Ana", "Bruna", "Larissa", "Patrícia", "Renata", "Sofia", "Aline", "Vanessa", "Débora", "Luana", "Gabriela", "Mariana", "Priscila", "Tatiane", "Isabela", "Natália", "Letícia"];
const FIRST_M = ["André", "Bruno", "Carlos", "Diego", "Eduardo", "Felipe", "Gabriel", "Henrique", "Igor", "Leonardo", "Marcelo", "Ricardo", "Rodrigo", "Thiago", "Vinícius", "Daniel", "Fábio"];
const LAST = ["Silva", "Santos", "Oliveira", "Souza", "Pereira", "Rodrigues", "Almeida", "Nascimento", "Lopes", "Barbosa", "Gomes", "Ribeiro", "Carvalho", "Teixeira", "Moreira", "Cardoso", "Rocha", "Dias", "Correia", "Mendes", "Freitas", "Araújo", "Castro", "Moraes"];
const OBJECTIVES = ["Emagrecimento", "Hipertrofia", "Reeducação alimentar", "Controle glicêmico", "Saúde intestinal", "Performance esportiva", "Hipertensão", "Gestação", "Colesterol alto", "Ganho de massa"];

/** 33 pacientes gerados, completando 48 na nutricionista principal (46 ativos, 2 inativos). */
function generatedPatients(ctx: Ctx, taken: Set<string>): SeedPatient[] {
  const { clock, rand, ids } = ctx;
  const out: SeedPatient[] = [];
  for (let g = 1; g <= 33; g++) {
    const sex: Sex = rand() < 0.55 ? "F" : "M";
    let name = "";
    do {
      name = `${pick(rand, sex === "F" ? FIRST_F : FIRST_M)} ${pick(rand, LAST)}`;
    } while (taken.has(normalize(name)));
    taken.add(normalize(name));
    const createdDaysAgo = g <= 2 ? g * 4 : 30 + Math.floor(rand() * 300);
    const patient = makePatient(
      {
        name,
        age: 20 + Math.floor(rand() * 45),
        sex,
        objective: pick(rand, OBJECTIVES),
        remoteCare: rand() < 0.4,
        createdDaysAgo,
        active: g !== 17,
        deactivatedDaysAgo: 50,
      },
      ctx,
    );
    const tpl = Math.floor(rand() * 4);
    patient.assessments = assessments(ctx, [
      [Math.min(createdDaysAgo, 10 + Math.floor(rand() * 40)), Math.round((55 + rand() * 45) * 10) / 10, Math.round((1.55 + rand() * 0.35) * 100) / 100],
    ]);
    patient.goals = [splitGoal(ids, patient, clock.at(Math.min(createdDaysAgo, 60), "10:00"), TEMPLATE_KCAL[tpl]!)];

    let scenario: PlanScenario = {};
    const roll = rand();
    if (g === 5) {
      scenario = { draft: { source: tpl, title: TEMPLATE_TITLES[tpl]!, editedAt: clock.at(2, "15:30") } };
    } else if (g <= 2 || roll < 0.25) {
      scenario = {};
    } else {
      const publishedDaysAgo = 5 + Math.floor(rand() * 40);
      scenario = {
        current: { source: tpl, title: TEMPLATE_TITLES[tpl]!, publishedDaysAgo, openedAt: clock.at(publishedDaysAgo, "20:30") },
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

/** Pacientes da segunda nutricionista (isolamento): um com plano e check-ins, outro com convite pendente. */
function secondNutritionistPatients(ctx: Ctx): SeedPatient[] {
  const { clock, ids } = ctx;
  const otavio = makePatient({ nutritionistKey: "nutri2", name: "Otávio Brandão", age: 39, sex: "M", objective: "Emagrecimento", createdDaysAgo: 60 }, ctx);
  otavio.assessments = assessments(ctx, [[20, 91.5, 1.76]]);
  otavio.goals = [splitGoal(ids, otavio, clock.at(21, "10:00"), 2000)];
  const silvia = makePatient(
    { nutritionistKey: "nutri2", name: "Sílvia Moura", age: 33, sex: "F", objective: "Saúde intestinal", createdDaysAgo: 3, invite: "pendente", inviteDaysAgo: 3 },
    ctx,
  );
  return [
    {
      patient: otavio,
      scenario: { current: { source: "nutri2", title: "Plano de emagrecimento", publishedDaysAgo: 18, openedAt: clock.at(18, "21:00") }, adherence: 0.8, checkinRate: 0.7 },
    },
    { patient: silvia, scenario: {} },
  ];
}

export function buildPatients(ctx: Ctx): SeedPatient[] {
  const named = namedPatients(ctx);
  const taken = new Set(named.map((s) => normalize(s.patient.name)));
  return [...named, ...generatedPatients(ctx, taken), ...secondNutritionistPatients(ctx)];
}
