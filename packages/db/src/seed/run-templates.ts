/**
 * Grava os modelos prontos do Nutrindo (default-templates.ts), visíveis a todas as contas.
 * Uso: pnpm db:seed:templates, depois de pnpm db:seed (lê apps/web/.env.local; usa DIRECT_URL ou DATABASE_URL).
 *
 * Separado do pnpm db:seed de propósito: em produção, só depois da revisão de um nutricionista.
 */
import { fileURLToPath } from "node:url";
import { createDb } from "../client";
import { seedDefaultTemplates } from "./default-templates";

const envFile = fileURLToPath(new URL("../../../../apps/web/.env.local", import.meta.url));
try {
  process.loadEnvFile(envFile);
} catch {
  // sem arquivo: usa as variáveis do ambiente
}

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Defina DIRECT_URL ou DATABASE_URL (ex.: em apps/web/.env.local).");
  process.exit(1);
}

const db = createDb(url);
try {
  const { saved, removed } = await seedDefaultTemplates(db);
  console.log(`Modelos prontos: ${saved} gravados, ${removed} removidos.`);
} finally {
  await db.$client.end();
}
