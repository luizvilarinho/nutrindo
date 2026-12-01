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
  const client = postgres(url, { prepare: false });
  return drizzle(client, { schema });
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
