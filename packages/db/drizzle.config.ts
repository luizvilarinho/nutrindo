import { defineConfig } from "drizzle-kit";

// Reaproveita o .env.local do app web para não duplicar variáveis.
try {
  process.loadEnvFile("../../apps/web/.env.local");
} catch {
  // sem arquivo: usa as variáveis já presentes no ambiente
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  // Para migrations use a conexão direta/session (porta 5432), não o pooler de transação.
  dbCredentials: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
  // O schema "auth" é gerenciado pelo Supabase.
  schemaFilter: ["public"],
});
