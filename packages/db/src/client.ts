import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDb>;

/**
 * Cria o cliente Drizzle.
 * `prepare: false` é necessário no pooler de transação do Supabase (porta 6543),
 * que é o recomendado para ambientes serverless como a Vercel.
 */
export function createDb(url: string) {
  const client = postgres(url, { prepare: false, ...sslOptions(url) });
  return drizzle(client, { schema });
}

/**
 * Banco remoto sempre com TLS: o postgres.js não criptografa por padrão e a URL do Supabase não traz
 * `sslmode`. Um `sslmode` explícito na URL prevalece; o banco local (docker) segue sem TLS.
 */
export function sslOptions(url: string): { ssl?: "require" } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ssl: "require" };
  }
  const { hostname, searchParams } = parsed;
  if (searchParams.has("sslmode")) return {};
  const local = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "host.docker.internal";
  return local ? {} : { ssl: "require" };
}

const globalForDb = globalThis as unknown as { db?: Database };

/** Instância única por processo (evita abrir conexões a cada hot reload em dev). */
export function getDb(): Database {
  if (!globalForDb.db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não definida");
    globalForDb.db = createDb(url);
  }
  return globalForDb.db;
}
