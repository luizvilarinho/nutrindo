/**
 * Importa a TACO 4ª edição para a tabela foods e, em seguida, os nomes amigáveis e as
 * medidas caseiras de referência (reference-measures.ts).
 * Uso: pnpm db:seed (lê apps/web/.env.local; usa DIRECT_URL ou DATABASE_URL)
 *
 * Idempotente: alimentos já importados (mesmo taco_code) são mantidos como estão,
 * para não sobrescrever correções feitas depois no banco; as medidas de referência são recriadas.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createDb } from "../client";
import { foods } from "../schema";
import { seedReferenceMeasures } from "./reference-measures";
import { tacoFoodToRow, type TacoFile } from "./taco";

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

const dataFile = new URL("../../data/taco-4a-edicao.json", import.meta.url);
const taco = JSON.parse(await readFile(dataFile, "utf8")) as TacoFile;
const rows = taco.foods.map(tacoFoodToRow);

const db = createDb(url);
let inserted = 0;
let reference = { foods: 0, measures: 0 };
try {
  await db.transaction(async (tx) => {
    for (let i = 0; i < rows.length; i += 100) {
      const result = await tx
        .insert(foods)
        .values(rows.slice(i, i + 100))
        .onConflictDoNothing({ target: foods.tacoCode })
        .returning({ id: foods.id });
      inserted += result.length;
    }
  });
  reference = await seedReferenceMeasures(db);
} finally {
  await db.$client.end();
}

const pending = rows.filter((r) => r.status === "pending").map((r) => r.name);
console.log(`TACO: ${inserted} alimentos inseridos, ${rows.length - inserted} já existiam.`);
console.log(`Pendentes (sem energia na TACO): ${pending.join("; ")}`);
console.log(`Medidas de referência: ${reference.measures} medidas em ${reference.foods} alimentos.`);
