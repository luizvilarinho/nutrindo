/**
 * Seed de desenvolvimento: apaga e recria as contas @nutrindo.test (a cascata limpa os dados delas)
 * e grava o cenário de demonstração. Só roda contra o Supabase local.
 * Uso: pnpm db:seed:dev (depois de pnpm db:migrate e pnpm db:seed)
 */
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { and, inArray, isNull } from "drizzle-orm";
import { contentOf, TERMS_VERSION, type Food } from "@nutrindo/core";
import { createDb } from "../../client";
import {
  anamneses,
  assessments,
  carePackages,
  carePayments,
  careSessions,
  checkIns,
  consents,
  foods,
  householdMeasures,
  invites,
  nutritionists,
  patientGoals,
  patients,
  pixSettings,
  planReads,
  plans,
  profiles,
  subscriptions,
  templates,
} from "../../schema";
import { REFERENCE_TACO_CODES } from "../reference-measures";
import { DEV_PIX } from "./care";
import { generateDevScenario } from "./scenario";
import { DEV_EMAIL_DOMAIN, DEV_PASSWORD, DEV_USERS, type DevUserKey } from "./users";

const envFile = fileURLToPath(new URL("../../../../../apps/web/.env.local", import.meta.url));
try {
  process.loadEnvFile(envFile);
} catch {
  // sem arquivo: usa as variáveis do ambiente
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Recusa qualquer URL que não aponte para a máquina local. */
function requireLocal(name: string, value: string | undefined): string {
  if (!value) fail(`Defina ${name} em apps/web/.env.local.`);
  let host = "";
  try {
    host = new URL(value).hostname;
  } catch {
    fail(`${name} não é uma URL válida.`);
  }
  if (!LOCAL_HOSTS.has(host)) fail(`${name} não aponta para 127.0.0.1/localhost. O seed de desenvolvimento só roda no banco local.`);
  return value;
}

const supabaseUrl = requireLocal("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/$/, "");
const databaseUrl = requireLocal("DATABASE_URL", process.env.DATABASE_URL);
const connectionUrl = process.env.DIRECT_URL ? requireLocal("DIRECT_URL", process.env.DIRECT_URL) : databaseUrl;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!secretKey) fail("Defina SUPABASE_SECRET_KEY em apps/web/.env.local (campo SECRET_KEY de `supabase status -o env`).");

// ---------- Admin API do GoTrue ----------

async function admin<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${supabaseUrl}/auth/v1/admin${path}`, {
    method,
    headers: { apikey: secretKey!, Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Admin API ${method} ${path.split("?")[0]}: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

type AdminUser = { id: string; email?: string };

async function deleteDevUsers(): Promise<number> {
  const found: AdminUser[] = [];
  for (let page = 1; ; page++) {
    const { users } = await admin<{ users: AdminUser[] }>("GET", `/users?page=${page}&per_page=200`);
    found.push(...users.filter((u) => u.email?.toLowerCase().endsWith(DEV_EMAIL_DOMAIN)));
    if (users.length < 200) break;
  }
  for (const u of found) await admin("DELETE", `/users/${u.id}`);
  return found.length;
}

async function createDevUsers(): Promise<Record<DevUserKey, string>> {
  const ids = {} as Record<DevUserKey, string>;
  for (const key of Object.keys(DEV_USERS) as DevUserKey[]) {
    const u = DEV_USERS[key];
    const created = await admin<AdminUser>("POST", "/users", {
      email: u.email,
      password: DEV_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: u.fullName },
    });
    ids[key] = created.id;
  }
  return ids;
}

// ---------- banco ----------

function chunks<T>(rows: T[], size = 500): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

const db = createDb(connectionUrl);

async function loadTacoFoods(): Promise<Map<number, Food>> {
  const rows = await db.select().from(foods).where(inArray(foods.tacoCode, REFERENCE_TACO_CODES.map(String)));
  const measures = await db
    .select()
    .from(householdMeasures)
    .where(and(inArray(householdMeasures.foodId, rows.map((r) => r.id)), isNull(householdMeasures.ownerId)));
  const map = new Map<number, Food>();
  for (const r of rows) {
    const own = measures.filter((m) => m.foodId === r.id);
    map.set(Number(r.tacoCode), {
      id: r.id,
      name: r.name,
      friendlyName: r.friendlyName ?? undefined,
      friendlyPlural: r.friendlyPlural ?? undefined,
      source: "taco",
      tacoCode: Number(r.tacoCode),
      group: r.category,
      per100g: { kcal: r.energyKcal, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG, fiberG: r.fiberG },
      measures: own.map((m) => ({
        id: m.id,
        label: m.label,
        plural: m.plural,
        grams: m.grams,
        source: m.source === "pof" ? "pof" : "nutricionista",
        reviewed: m.reviewed,
      })),
      status: r.energyKcal == null ? "pendente" : "ativo",
    });
  }
  const missing = REFERENCE_TACO_CODES.filter((code) => !map.get(code)?.measures.length);
  if (missing.length > 0) fail(`Faltam alimentos ou medidas de referência da TACO (${missing.join(", ")}). Rode pnpm db:seed antes.`);
  return map;
}

const PLAN_STATUS = { rascunho: "draft", publicado: "published", arquivado: "archived" } as const;
const PACKAGE_KIND = { avulsa: "single", pacote: "package" } as const;
const PAYMENT_KIND = { pagamento: "payment", devolucao: "refund" } as const;
const PAYMENT_METHOD = { pix: "pix", dinheiro: "cash", cartao: "card", transferencia: "transfer", outro: "other" } as const;
const SESSION_OUTCOME = { realizada: "done", falta: "missed" } as const;
const PIX_KEY_TYPE = { aleatoria: "random", cpf: "cpf", cnpj: "cnpj", telefone: "phone", email: "email" } as const;
const CHECKIN_STATUS = { segui: "followed", parcial: "partial", nao: "missed" } as const;

try {
  const tacoFoods = await loadTacoFoods();
  const deleted = await deleteDevUsers();
  const userIds = await createDevUsers();
  const now = new Date();
  const scenario = generateDevScenario({ now, tacoFoods, uuid: randomUUID, token: () => randomBytes(32).toString("base64url") });
  const nutriId = (key: "nutri" | "nutri2") => userIds[key];

  await db.transaction(async (tx) => {
    const keys = Object.keys(DEV_USERS) as DevUserKey[];
    await tx.insert(profiles).values(
      keys.map((k) => ({ id: userIds[k], fullName: DEV_USERS[k].fullName, phone: DEV_USERS[k].phone, defaultArea: DEV_USERS[k].area, onboardedAt: now })),
    );
    await tx.insert(nutritionists).values([
      { userId: nutriId("nutri"), crnRegion: 3, crnNumber: "12345", contactPhone: DEV_USERS.nutri.phone, inactivityDays: 3, showNumbersByDefault: true },
      { userId: nutriId("nutri2"), crnRegion: 4, crnNumber: "23456", contactPhone: DEV_USERS.nutri2.phone, inactivityDays: 5, showNumbersByDefault: false },
    ]);
    // Assinatura fictícia na Essencial, para a conta principal (mais de 10 pacientes ativos) poder cadastrar.
    // O id não existe no Mercado Pago: mudar de faixa com ela falha.
    await tx.insert(subscriptions).values({
      id: randomUUID(),
      nutritionistId: nutriId("nutri"),
      planId: "essencial",
      status: "active",
      mpPreapprovalId: "dev-seed-nutri",
      nextPaymentDate: new Date(now.getTime() + 12 * 24 * 60 * 60 * 1000),
    });
    // Aceite LGPD do cadastro de cada conta.
    await tx.insert(consents).values(keys.map((k) => ({ userId: userIds[k], patientId: null, kind: "lgpd" as const, termsVersion: TERMS_VERSION, acceptedAt: now })));

    for (const f of scenario.ownFoods) {
      await tx.insert(foods).values({
        id: f.id,
        name: f.name,
        category: f.group,
        source: "nutritionist",
        status: "approved",
        energyKcal: f.per100g.kcal,
        proteinG: f.per100g.proteinG,
        carbsG: f.per100g.carbsG,
        fatG: f.per100g.fatG,
        fiberG: f.per100g.fiberG,
        friendlyName: f.friendlyName ?? null,
        friendlyPlural: f.friendlyPlural ?? null,
        referenceGrams: f.referenceGrams ?? null,
        ownerId: nutriId(f.nutritionistKey),
        createdAt: f.createdAt ? new Date(f.createdAt) : now,
      });
      await tx.insert(householdMeasures).values(
        f.measures.map((m) => ({ id: m.id, foodId: f.id, ownerId: nutriId(f.nutritionistKey), label: m.label, plural: m.plural, grams: m.grams, source: "nutritionist" as const, reviewed: m.reviewed })),
      );
    }

    await tx.insert(patients).values(
      scenario.patients.map((p) => ({
        id: p.id,
        nutritionistId: nutriId(p.nutritionistKey),
        userId: p.accountKey ? userIds[p.accountKey] : null,
        name: p.name,
        email: p.email,
        phone: p.phone,
        birthDate: p.birthDate,
        sex: p.sex,
        objective: p.objective,
        remoteCare: p.remoteCare,
        active: p.active,
        hideNumbers: p.hideNumbers,
        deactivatedAt: p.deactivatedAt ? new Date(p.deactivatedAt) : null,
        createdAt: new Date(p.createdAt),
        updatedAt: new Date(p.createdAt),
      })),
    );
    const withInvite = scenario.patients.filter((p) => p.invite);
    await tx.insert(invites).values(
      withInvite.map((p) => {
        const i = p.invite!;
        return {
          patientId: p.id,
          nutritionistId: nutriId(p.nutritionistKey),
          token: i.token,
          channel: i.channel,
          status: i.status,
          expiresAt: new Date(i.expiresAt),
          sentAt: new Date(i.sentAt),
          acceptedAt: i.acceptedAt ? new Date(i.acceptedAt) : null,
          acceptedBy: i.acceptedAt && p.accountKey ? userIds[p.accountKey] : null,
          revokedAt: i.revokedAt ? new Date(i.revokedAt) : null,
          createdAt: new Date(i.sentAt),
        };
      }),
    );
    const linkConsents = scenario.patients.flatMap((p) =>
      p.accountKey
        ? p.consents.map((c) => ({ userId: userIds[p.accountKey!], patientId: p.id, kind: c.kind, termsVersion: c.version, acceptedAt: new Date(c.acceptedAt) }))
        : [],
    );
    if (linkConsents.length > 0) await tx.insert(consents).values(linkConsents);

    const withAnamnesis = scenario.patients.filter((p) => p.anamnesis);
    if (withAnamnesis.length > 0)
      await tx.insert(anamneses).values(
        withAnamnesis.map((p) => {
          const { updatedAt, ...a } = p.anamnesis!;
          return { patientId: p.id, ...a, updatedBy: nutriId(p.nutritionistKey), updatedAt: new Date(updatedAt) };
        }),
      );
    await tx.insert(assessments).values(
      scenario.patients.flatMap((p) => p.assessments.map((a) => ({ id: a.id, patientId: p.id, date: a.date, weightKg: a.weightKg, heightM: a.heightM }))),
    );
    await tx.insert(patientGoals).values(
      scenario.patients.flatMap((p) =>
        p.goals.map((g) => ({
          id: g.id,
          patientId: p.id,
          kcal: g.kcal,
          proteinG: g.proteinG,
          carbsG: g.carbsG,
          fatG: g.fatG,
          fiberG: g.fiberG,
          macroInputMode: g.macroInputMode,
          macroPct: g.macroPct ?? null,
          referenceWeightKg: g.referenceWeightKg,
          source: g.source,
          formula: g.formula ?? null,
          createdAt: new Date(g.createdAt),
        })),
      ),
    );

    // Contratações, pagamentos e consultas. Só a principal tem chave Pix (fictícia).
    const { packages, payments, sessions } = scenario.care;
    await tx.insert(pixSettings).values({ nutritionistId: nutriId("nutri"), ...DEV_PIX, keyType: PIX_KEY_TYPE[DEV_PIX.keyType] });
    await tx.insert(carePackages).values(
      packages.map((p) => ({
        ...p,
        kind: PACKAGE_KIND[p.kind],
        createdAt: new Date(p.createdAt),
        updatedAt: new Date(p.createdAt),
        closedAt: p.closedAt ? new Date(p.closedAt) : null,
        voidedAt: p.voidedAt ? new Date(p.voidedAt) : null,
      })),
    );
    await tx.insert(carePayments).values(
      payments.map((p) => ({
        id: p.id,
        packageId: p.packageId,
        kind: PAYMENT_KIND[p.kind],
        amountCents: p.amountCents,
        paidOn: p.date,
        method: PAYMENT_METHOD[p.method],
        note: p.note,
        voidedAt: p.voidedAt ? new Date(p.voidedAt) : null,
        createdAt: new Date(p.createdAt),
      })),
    );
    await tx.insert(careSessions).values(
      sessions.map((s) => ({
        id: s.id,
        patientId: s.patientId,
        packageId: s.packageId,
        occurredOn: s.date,
        outcome: SESSION_OUTCOME[s.result],
        voidedAt: s.voidedAt ? new Date(s.voidedAt) : null,
        createdAt: new Date(s.createdAt),
      })),
    );

    await tx.insert(templates).values(
      scenario.templates.map((t) => ({
        id: t.id,
        nutritionistId: nutriId(t.nutritionistKey),
        kind: t.kind === "plano" ? ("plan" as const) : ("meal" as const),
        name: t.name,
        description: t.description,
        content: contentOf(t),
        createdAt: new Date(t.createdAt),
        updatedAt: new Date(t.createdAt),
      })),
    );
    for (const batch of chunks(scenario.plans, 100)) {
      await tx.insert(plans).values(
        batch.map((p) => ({
          id: p.id,
          patientId: p.patientId,
          nutritionistId: nutriId(p.nutritionistKey),
          title: p.title,
          status: PLAN_STATUS[p.status],
          goal: p.goal,
          content: contentOf(p),
          basedOn: p.basedOn,
          endsOn: p.endsOn,
          publishedAt: p.publishedAt ? new Date(p.publishedAt) : null,
          archivedAt: p.archivedAt ? new Date(p.archivedAt) : null,
          createdAt: new Date(p.createdAt),
          updatedAt: new Date(p.updatedAt),
        })),
      );
    }
    const reads = scenario.plans.filter((p) => p.status !== "rascunho" && p.firstOpenedAt);
    if (reads.length > 0)
      await tx.insert(planReads).values(reads.map((p) => ({ planId: p.id, patientId: p.patientId, firstOpenedAt: new Date(p.firstOpenedAt!) })));
    for (const batch of chunks(scenario.checkIns)) {
      await tx.insert(checkIns).values(
        batch.map((c) => ({
          id: c.id,
          patientId: c.patientId,
          planId: c.planId,
          mealId: c.mealId,
          mealName: c.mealName,
          date: c.date,
          status: CHECKIN_STATUS[c.status],
          note: c.note,
          createdAt: new Date(c.at),
          updatedAt: new Date(c.at),
        })),
      );
    }
  });

  const count = (status: string) => scenario.plans.filter((p) => p.status === status).length;
  console.log(`Contas @nutrindo.test: ${deleted} apagadas, ${Object.keys(userIds).length} criadas.`);
  console.log(
    `Criados: ${scenario.patients.length} pacientes, ${scenario.patients.filter((p) => p.invite).length} convites, ` +
      `${count("publicado")} planos publicados, ${count("arquivado")} arquivados, ${count("rascunho")} rascunhos, ` +
      `${scenario.templates.length} modelos, ${scenario.ownFoods.length} alimentos próprios, ${scenario.checkIns.length} check-ins, ` +
      `${scenario.care.packages.length} contratações, ${scenario.care.payments.length} pagamentos e devoluções, ${scenario.care.sessions.length} consultas.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
