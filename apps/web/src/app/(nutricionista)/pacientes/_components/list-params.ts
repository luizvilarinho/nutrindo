// Estado inicial dos filtros da lista de pacientes a partir da URL (lido no server page).
// Ex.: /pacientes?foco=atencao, /pacientes?acesso=sem-convite, /pacientes?plano=rascunho, /pacientes?ordem=adesao, /pacientes?foco=a-receber&situacao=todos
import type { PatientListFilter } from "@nutrindo/core";

export type ListParams = {
  situation: NonNullable<PatientListFilter["situation"]>;
  focus: NonNullable<PatientListFilter["focus"]>;
  access: NonNullable<PatientListFilter["access"]>;
  plan: NonNullable<PatientListFilter["plan"]>;
  sort: NonNullable<PatientListFilter["sort"]>;
};

const SITUATION: ListParams["situation"][] = ["ativos", "inativos", "todos"];
const FOCUS: ListParams["focus"][] = ["todos", "atencao", "sem-checkin", "pouco-registro", "nao-lido", "sem-plano", "a-receber"];
const ACCESS: ListParams["access"][] = ["todos", "sem-convite", "convite-pendente", "convite-expirado", "ativo"];
const PLAN: ListParams["plan"][] = ["todos", "publicado", "rascunho", "sem-plano", "nao-lido"];
const SORT: ListParams["sort"][] = ["nome", "adesao", "checkin"];

function pick<T extends string>(value: string | string[] | undefined, allowed: T[]): T {
  const v = typeof value === "string" ? value : undefined;
  return allowed.find((a) => a === v) ?? allowed[0];
}

export function parseListParams(sp: Record<string, string | string[] | undefined>): ListParams {
  return {
    situation: pick(sp.situacao, SITUATION),
    focus: pick(sp.foco, FOCUS),
    access: pick(sp.acesso, ACCESS),
    plan: pick(sp.plano, PLAN),
    sort: pick(sp.ordem, SORT),
  };
}

/** Filtros em um texto só, para comparar duas visões da lista. */
export function listParamsKey(params: ListParams): string {
  return [params.situation, params.focus, params.access, params.plan, params.sort].join("|");
}
