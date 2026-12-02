import "server-only";
import { createCaller } from "@nutrindo/api";
import { headers } from "next/headers";
import { connection } from "next/server";
import { createContext } from "./context";

/** Caller da API com o contexto da requisição (guardas de área nos layouts). Use dentro de `<Suspense>`. */
export async function getServerCaller() {
  // A leitura da sessão (Supabase) e do banco é sempre da requisição: nada disso entra no prerender.
  await connection();
  return createCaller(await createContext(await headers()));
}
