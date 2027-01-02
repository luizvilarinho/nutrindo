"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { usePatientListHref } from "./list-href";
import { listParamsKey, parseListParams, type ListParams } from "./list-params";
import { PatientList } from "./patient-list";

/**
 * O Next guarda a lista escondida com o estado dela e a mostra de novo na próxima visita. Um link com os filtros da
 * última visão (a trilha "Pacientes") a retoma como estava, com busca e página; com outros filtros, a lista recomeça
 * com os do link. Sem isso, "Ver pacientes" da tela do mês poderia abrir com um filtro antigo.
 */
export function PatientListVisit({ initial }: { initial: ListParams }) {
  const { bfcacheId } = useRouter(); // muda a cada navegação por link; no voltar do navegador, é o mesmo
  const last = new URL(usePatientListHref(), "http://x").searchParams;
  const filters = listParamsKey(initial);
  const visit = `${bfcacheId}|${filters}`;
  const [shown, setShown] = useState({ visit, mount: 0 });
  if (shown.visit !== visit) {
    const resume = filters === listParamsKey(parseListParams(Object.fromEntries(last)));
    setShown({ visit, mount: resume ? shown.mount : shown.mount + 1 });
  }
  return <PatientList key={shown.mount} initial={initial} />;
}
