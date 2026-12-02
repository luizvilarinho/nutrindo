import { randomUUID } from "node:crypto";
import type { AppArea, ConsentKind } from "@nutrindo/core";
import { TERMS_VERSION } from "@nutrindo/core";
import { createDb, schema, type Database } from "@nutrindo/db";
import { eq, sql } from "drizzle-orm";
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

/** Usuário de teste: linha em auth.users e o AuthUser que vai no contexto. */
export async function createUser(tx: Database, opts: { email?: string } = {}): Promise<AuthUser> {
  const id = randomUUID();
  const email = opts.email ?? `teste-${id.slice(0, 8)}@harness.test`;
  await tx.execute(sql`insert into auth.users (id, email, aud, role) values (${id}, ${email}, 'authenticated', 'authenticated')`);
  return { id, email, lastSignInAt: new Date(), hasPassword: true };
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

/** Caller com o contexto daquele usuário (null = anônimo). */
export function callerFor(tx: Database, user: AuthUser | null) {
  return createCaller({ db: tx, user, appUrl: "http://127.0.0.1:3200", email: null });
}
