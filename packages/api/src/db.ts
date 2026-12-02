import type { Database } from "@nutrindo/db";

/** Banco ou transação: as funções que recebem um deles só usam estas operações. */
export type DbExecutor = Pick<Database, "select" | "selectDistinctOn" | "insert" | "update" | "delete" | "execute">;
