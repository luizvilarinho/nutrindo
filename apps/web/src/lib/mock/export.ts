import { toISODate } from "../format";
import { TACO_CITATION } from "./seed/foods";
import type { MockDb } from "./types";

/** Exportação completa (RF-14) em JSON. Fora a TACO, que é pública: vão só os alimentos próprios. */
export function buildExport(db: MockDb, at: Date = new Date()): { filename: string; json: string } {
  const data = {
    geradoEm: at.toISOString(),
    formato: "nutrindo-exportacao/1",
    nutricionista: db.nutritionist,
    configuracoes: db.settings,
    pacientes: db.patients,
    planos: db.plans,
    modelos: db.templates,
    checkIns: db.checkIns,
    alimentosProprios: db.foods.filter((f) => f.source === "proprio"),
    fonteDosValores: TACO_CITATION,
  };
  return { filename: `nutrindo-exportacao-${toISODate(at)}.json`, json: JSON.stringify(data, null, 2) };
}
