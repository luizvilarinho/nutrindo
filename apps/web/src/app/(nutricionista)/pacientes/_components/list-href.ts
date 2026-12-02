// Última visão da lista de pacientes (com os filtros da URL), só nesta aba: a trilha "Pacientes" volta para ela.
import { useSyncExternalStore } from "react";

const KEY = "nutrindo:lista-pacientes";
const LIST = "/pacientes";

/** Só a lista, com ou sem filtros: nada de fora entra na trilha. */
function isListHref(href: string | null): href is string {
  return href === LIST || (href?.startsWith(`${LIST}?`) ?? false);
}

export function rememberPatientListHref(href: string): void {
  try {
    if (isListHref(href)) window.sessionStorage.setItem(KEY, href);
  } catch {
    // Sem sessionStorage (modo privado, cota): a trilha volta para a lista sem filtros.
  }
}

function read(): string {
  try {
    const href = window.sessionStorage.getItem(KEY);
    return isListHref(href) ? href : LIST;
  } catch {
    return LIST;
  }
}

const noop = () => () => {};

/** Endereço da lista para a trilha e o "Voltar para Pacientes". No servidor, a lista sem filtros. */
export function usePatientListHref(): string {
  return useSyncExternalStore(noop, read, () => LIST);
}
