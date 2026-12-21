import { originLabel, type ServerConversionEvent } from "@nutrindo/core";
import { schema } from "@nutrindo/db";
import { eq } from "drizzle-orm";
import type { DbExecutor } from "./db";

/**
 * Envio dos eventos de conversão do servidor. Quem monta o contexto escolhe a implementação (no web, o Vercel
 * Web Analytics); a API não conhece a Vercel. null: não envia (ambiente local, prévias, testes).
 */
export type ConversionTracker = (event: ServerConversionEvent) => Promise<void>;

/**
 * Dispara o evento depois de gravada a mudança (fora da transação). Nunca derruba a ação: falha do envio, ou da
 * leitura da origem, vira uma linha no log, sem dados. `event` em função: só lê o banco se houver para quem mandar.
 */
export async function emitConversion(
  tracker: ConversionTracker | null | undefined,
  event: ServerConversionEvent | (() => Promise<ServerConversionEvent>),
): Promise<void> {
  if (!tracker) return;
  try {
    await tracker(typeof event === "function" ? await event() : event);
  } catch (e) {
    console.warn(`Evento de conversão não enviado (${e instanceof Error ? e.name : "erro"}).`);
  }
}

/** `origem` dos eventos da nutricionista: o `utm_source` gravado no onboarding ou `direto`. */
export async function nutritionistOrigin(db: DbExecutor, nutritionistId: string): Promise<string> {
  const [row] = await db
    .select({ source: schema.nutritionists.utmSource })
    .from(schema.nutritionists)
    .where(eq(schema.nutritionists.userId, nutritionistId))
    .limit(1);
  return originLabel(row?.source);
}
