import { randomUUID } from "node:crypto";
import type { AppArea, ConsentKind, PlanContent } from "@nutrindo/core";
import { TERMS_VERSION } from "@nutrindo/core";
import { createDb, schema, sslOptions, type Database, type NewCarePackageRow, type NewSubscriptionRow, type SubscriptionRow } from "@nutrindo/db";
import { eq, sql } from "drizzle-orm";
import type { ServerConversionEvent } from "@nutrindo/core";
import type { BillingGateway } from "../billing/gateway";
import type { ConversionTracker } from "../conversion";
import type { EmailSender } from "../email";
import { createCaller } from "../root";
import type { AuthUser } from "../trpc";

// Testes da API contra o Postgres local. Cada teste roda numa transação desfeita no fim.
try {
  process.loadEnvFile(new URL("../../../../apps/web/.env.local", import.meta.url));
} catch {
  // sem arquivo: usa as variáveis já presentes no ambiente
}

export const DATABASE_URL = process.env.DATABASE_URL;
export const hasDb = Boolean(DATABASE_URL);
if (!hasDb) console.warn("DATABASE_URL não definida: testes da API pulados.");

let db: Database | null = null;

function getTestDb(): Database {
  db ??= createDb(DATABASE_URL!);
  return db;
}

export async function closeTestDb(): Promise<void> {
  await db?.$client.end();
  db = null;
}

class Rollback extends Error {}

/** Roda `fn` numa transação e desfaz tudo no fim, mesmo se passar. */
export async function withRollback<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
  let result: T;
  try {
    await getTestDb().transaction(async (tx) => {
      // A transação tem a mesma API do banco para o que a API usa.
      result = await fn(tx as unknown as Database);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  return result!;
}

/**
 * Grava de verdade, para testar duas conexões ao mesmo tempo (`withRollback` usa uma transação só). Entrega uma
 * nutricionista e apaga tudo dela no fim. Só no banco local.
 */
export async function withCommitted<T>(fn: (db: Database, nutritionist: AuthUser) => Promise<T>): Promise<T> {
  // `sslOptions` só dispensa o TLS para a máquina local (ou com `sslmode` na URL, que o banco local não usa).
  if (sslOptions(DATABASE_URL!).ssl || new URL(DATABASE_URL!).searchParams.has("sslmode")) throw new Error("withCommitted só roda no banco local.");
  const db = getTestDb();
  const nutritionist = await db.transaction((tx) => createNutritionist(tx as unknown as Database));
  try {
    return await fn(db, nutritionist);
  } finally {
    await db.execute(sql`delete from auth.users where id = ${nutritionist.id}`);
    await db.delete(schema.auditEvents).where(eq(schema.auditEvents.actorUserId, nutritionist.id));
  }
}

/** Usuário de teste: linha em auth.users e o AuthUser que vai no contexto. */
export async function createUser(tx: Database, opts: { email?: string } = {}): Promise<AuthUser> {
  const id = randomUUID();
  const email = opts.email ?? `teste-${id.slice(0, 8)}@harness.test`;
  await tx.execute(sql`insert into auth.users (id, email, aud, role) values (${id}, ${email}, 'authenticated', 'authenticated')`);
  return { id, email, sessionSignedInAt: new Date(), hasPassword: true };
}

export async function createProfile(
  tx: Database,
  user: AuthUser,
  opts: { fullName?: string; defaultArea?: AppArea | null } = {},
): Promise<void> {
  await tx.insert(schema.profiles).values({
    id: user.id,
    fullName: opts.fullName ?? "Pessoa de Teste",
    defaultArea: opts.defaultArea ?? null,
    onboardedAt: new Date(),
  });
}

/** Nutricionista com perfil e CRN. */
export async function createNutritionist(tx: Database, opts: { fullName?: string } = {}): Promise<AuthUser> {
  const user = await createUser(tx);
  await createProfile(tx, user, { fullName: opts.fullName ?? "Nutricionista de Teste", defaultArea: "nutritionist" });
  await tx.insert(schema.nutritionists).values({ userId: user.id, crnRegion: 3, crnNumber: "12345", contactPhone: "11987654321" });
  return user;
}

/** Paciente de um nutricionista, sem conta (o vínculo vem de `linkPatient`). */
export async function createPatient(
  tx: Database,
  nutritionistId: string,
  opts: { name?: string; email?: string | null; active?: boolean; remoteCare?: boolean } = {},
): Promise<{ id: string }> {
  const [row] = await tx
    .insert(schema.patients)
    .values({
      nutritionistId,
      name: opts.name ?? "Paciente de Teste",
      email: opts.email ?? null,
      active: opts.active ?? true,
      remoteCare: opts.remoteCare ?? false,
    })
    .returning({ id: schema.patients.id });
  return row!;
}

/**
 * Liga a conta ao paciente como o aceite do convite faria: `patients.user_id`, convite aceito
 * e os consentimentos pedidos (padrão: LGPD e, se remoto, TCLE).
 */
export async function linkPatient(
  tx: Database,
  patient: { id: string },
  user: AuthUser,
  opts: { consents?: ConsentKind[]; acceptedAt?: Date } = {},
): Promise<void> {
  const [p] = await tx
    .update(schema.patients)
    .set({ userId: user.id })
    .where(eq(schema.patients.id, patient.id))
    .returning();
  const acceptedAt = opts.acceptedAt ?? new Date();
  await tx.insert(schema.invites).values({
    patientId: p!.id,
    nutritionistId: p!.nutritionistId,
    token: `token-${randomUUID()}`,
    channel: "link",
    status: "accepted",
    expiresAt: new Date(acceptedAt.getTime() + 30 * 86_400_000),
    acceptedAt,
    acceptedBy: user.id,
  });
  const kinds = opts.consents ?? (p!.remoteCare ? ["lgpd", "tcle"] : ["lgpd"]);
  for (const kind of kinds) {
    await tx.insert(schema.consents).values({ userId: user.id, patientId: p!.id, kind, termsVersion: TERMS_VERSION });
  }
}

/** Plano com duas refeições ("m1" café às 00:00 e "m2" almoço às 00:01), publicado por padrão há 3 dias. */
export async function createPlan(
  tx: Database,
  patient: { id: string },
  nutritionistId: string,
  opts: { status?: "draft" | "published" | "archived"; publishedAt?: Date; endsOn?: string; content?: PlanContent } = {},
): Promise<{ id: string }> {
  const status = opts.status ?? "published";
  const [plan] = await tx
    .insert(schema.plans)
    .values({
      patientId: patient.id,
      nutritionistId,
      title: "Plano",
      status,
      publishedAt: status === "draft" ? null : (opts.publishedAt ?? new Date(Date.now() - 3 * 86_400_000)),
      archivedAt: status === "archived" ? new Date() : null,
      endsOn: opts.endsOn ?? null,
      content: opts.content ?? {
        generalNotes: "",
        meals: [
          { id: "m1", name: "Café da manhã", time: "00:00", items: [], notes: "", options: [] },
          { id: "m2", name: "Almoço", time: "00:01", items: [], notes: "", options: [] },
        ],
      },
    })
    .returning({ id: schema.plans.id });
  return plan!;
}

/**
 * Assinatura do nutricionista, por padrão ativa na Essencial com a próxima cobrança em 12 dias.
 * O `mpPreapprovalId` só existe no Mercado Pago falso se o teste o puser lá.
 */
export async function createSubscription(
  tx: Database,
  nutritionistId: string,
  opts: Partial<Omit<NewSubscriptionRow, "nutritionistId">> = {},
): Promise<SubscriptionRow> {
  const id = opts.id ?? randomUUID();
  const [row] = await tx
    .insert(schema.subscriptions)
    .values({
      planId: "essencial",
      status: "active",
      mpPreapprovalId: `pre-${id}`,
      nextPaymentDate: new Date(Date.now() + 12 * 86_400_000),
      ...opts,
      id,
      nutritionistId,
    })
    .returning();
  return row!;
}

/** Contratação gravada direto no banco: por padrão, pacote de 4 consultas por R$ 600,00. */
export async function createCarePackage(
  tx: Database,
  patient: { id: string },
  opts: Partial<Omit<NewCarePackageRow, "patientId">> & { paidCents?: number; sessions?: number } = {},
): Promise<{ id: string }> {
  const { paidCents = 0, sessions = 0, ...values } = opts;
  const id = values.id ?? randomUUID();
  await tx.insert(schema.carePackages).values({
    kind: "package",
    description: "Pacote de 4 consultas",
    sessionCount: 4,
    priceCents: 60000,
    contractedOn: "2026-01-05",
    ...values,
    id,
    patientId: patient.id,
  });
  if (paidCents) await tx.insert(schema.carePayments).values({ id: randomUUID(), packageId: id, kind: "payment", amountCents: paidCents, paidOn: "2026-01-05", method: "pix" });
  for (let i = 0; i < sessions; i++) {
    await tx.insert(schema.careSessions).values({ id: randomUUID(), patientId: patient.id, packageId: id, occurredOn: "2026-01-10", outcome: "done" });
  }
  return { id };
}

/** Caller com o contexto daquele usuário (null = anônimo). */
export function callerFor(
  tx: Database,
  user: AuthUser | null,
  opts: { billing?: BillingGateway | null; conversions?: ConversionTracker | null; email?: EmailSender | null } = {},
) {
  return createCaller({
    db: tx,
    user,
    appUrl: "http://127.0.0.1:3200",
    email: opts.email ?? null,
    billing: opts.billing ?? null,
    conversions: opts.conversions ?? null,
  });
}

/** Emissor de eventos de conversão que só guarda o que recebeu (`events`). */
export function recordConversions() {
  const events: ServerConversionEvent[] = [];
  const track: ConversionTracker = async (event) => {
    events.push(event);
  };
  return { events, track };
}
