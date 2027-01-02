"use client";

import { contentOf, hasCoherentDays, type Plan, type PlanTextField, withContent } from "@nutrindo/core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { errorCode, errorMessage, isConflict, isUnauthorized } from "@/lib/api/errors";
import { useSaveDraft } from "@/lib/api/plans";

/**
 * Autosave do rascunho. A edição é local e imediata; 800 ms depois da última alteração o
 * rascunho vai para o servidor com a `revision` que a tela conhece (trava otimista). Uma gravação
 * por vez: o que mudar durante a gravação sai na seguinte. O rascunho não gravado fica no
 * `sessionStorage` da aba (só desta aba, some ao fechar) e volta ao reabrir se a revisão bater.
 */

export type SaveState =
  /** Tudo gravado. */
  | "salvo"
  /** Alteração local esperando ou em gravação. */
  | "salvando"
  /** Falhou (rede ou servidor); tenta de novo sozinho, exceto se o servidor recusou o conteúdo. */
  | "erro"
  /** Outra aba gravou antes: para de gravar até recarregar. */
  | "conflito"
  /** Sessão expirou: o rascunho fica guardado na aba até entrar de novo. */
  | "sessao";

export type ServerDraft = {
  plan: Plan;
  revision: number;
  /** Ligação do rascunho com o plano publicado de onde veio; null se ele não está mais no ar. */
  origin: { isEdit: boolean; newerTexts: { field: PlanTextField; text: string }[] } | null;
};

const DEBOUNCE_MS = 800;
const RETRY_MS = 5000;

type Stored = { baseRevision: number; title: string; content: ReturnType<typeof contentOf> };

const storageKey = (planId: string) => `nutrindo:draft:${planId}`;

function readStored(planId: string): Stored | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(planId));
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

function writeStored(planId: string, value: Stored | null) {
  try {
    if (value) window.sessionStorage.setItem(storageKey(planId), JSON.stringify(value));
    else window.sessionStorage.removeItem(storageKey(planId));
  } catch {
    // Sem sessionStorage (modo privado, cota): o autosave continua, só sem a cópia local.
  }
}

/** Rascunho guardado na aba para esta revisão (descarta o que for de outra revisão). */
function restore(server: ServerDraft): Plan | null {
  if (typeof window === "undefined" || server.plan.status !== "rascunho") return null;
  const stored = readStored(server.plan.id);
  if (!stored) return null;
  if (stored.baseRevision !== server.revision || !Array.isArray(stored.content?.meals) || !hasCoherentDays(stored.content)) {
    writeStored(server.plan.id, null);
    return null;
  }
  return { ...withContent(server.plan, stored.content), title: stored.title };
}

export function useDraft(server: ServerDraft) {
  const planId = server.plan.id;
  const { mutateAsync: save } = useSaveDraft();

  const [initial] = useState(() => {
    const restored = restore(server);
    return { plan: restored ?? server.plan, restored: restored !== null };
  });
  const [plan, setPlan] = useState<Plan>(initial.plan);
  const [state, setState] = useState<SaveState>(initial.restored ? "salvando" : "salvo");
  const [savedAt, setSavedAt] = useState(server.plan.updatedAt);
  const [errorText, setErrorText] = useState<string | null>(null);

  const planRef = useRef(plan);
  const revisionRef = useRef(server.revision);
  /** Alterações locais ainda não confirmadas pelo servidor. */
  const dirtyRef = useRef(initial.restored);
  /** Conta as edições: diz se algo mudou durante a gravação. */
  const editsRef = useRef(0);
  const savingRef = useRef<Promise<void> | null>(null);
  const blockedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runRef = useRef<() => void>(() => undefined);

  const schedule = useCallback((ms: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => runRef.current(), ms);
  }, []);

  const persist = useCallback(() => {
    const p = planRef.current;
    writeStored(planId, { baseRevision: revisionRef.current, title: p.title, content: contentOf(p) });
  }, [planId]);

  const run = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (savingRef.current || blockedRef.current || !dirtyRef.current) return;
    const snapshot = planRef.current;
    const editsAt = editsRef.current;
    let retry = false;
    setState("salvando");
    savingRef.current = save({
        id: planId,
        revision: revisionRef.current,
        title: snapshot.title,
        content: contentOf(snapshot),
      })
      .then(
        (r) => {
          revisionRef.current = r.revision;
          setSavedAt(r.updatedAt.toISOString());
          setErrorText(null);
          if (editsRef.current === editsAt) {
            dirtyRef.current = false;
            writeStored(planId, null);
            setState("salvo");
          } else {
            // Mudou durante a gravação: a cópia local passa a valer sobre a revisão nova.
            persist();
          }
        },
        (e: unknown) => {
          if (isConflict(e)) {
            blockedRef.current = true;
            setState("conflito");
          } else if (isUnauthorized(e)) {
            blockedRef.current = true;
            setState("sessao");
          } else {
            setState("erro");
            // Conteúdo recusado não melhora tentando de novo; rede e servidor, sim.
            retry = errorCode(e) !== "BAD_REQUEST";
            setErrorText(errorMessage(e, "Não foi possível salvar. Confira sua conexão."));
          }
        },
      )
      .finally(() => {
        savingRef.current = null;
        if (blockedRef.current || !dirtyRef.current) return;
        if (retry) schedule(RETRY_MS);
        else if (editsRef.current !== editsAt) runRef.current();
      });
  }, [planId, persist, save, schedule]);

  // O temporizador e a gravação seguinte chamam sempre a versão atual.
  useLayoutEffect(() => {
    runRef.current = run;
  }, [run]);

  /** Aplica uma edição pura ao rascunho (ignorada com conflito ou sessão expirada). */
  const edit = useCallback(
    (recipe: (p: Plan) => Plan) => {
      if (blockedRef.current || planRef.current.status !== "rascunho") return;
      const next = recipe(planRef.current);
      planRef.current = next;
      setPlan(next);
      dirtyRef.current = true;
      editsRef.current += 1;
      persist();
      setState((s) => (s === "erro" ? s : "salvando"));
      schedule(DEBOUNCE_MS);
    },
    [persist, schedule],
  );

  /** Grava já o que estiver pendente e espera. `true` = tudo gravado. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timerRef.current) clearTimeout(timerRef.current);
    for (let i = 0; i < 5; i += 1) {
      if (savingRef.current) {
        await savingRef.current;
        continue;
      }
      if (blockedRef.current) return false;
      if (!dirtyRef.current) return true;
      runRef.current();
      if (!savingRef.current) return false;
    }
    return !dirtyRef.current && !blockedRef.current;
  }, []);

  /** Passa a valer a versão do servidor (descarta o que for local). */
  const adopt = useCallback(
    (fresh: ServerDraft) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      planRef.current = fresh.plan;
      revisionRef.current = fresh.revision;
      dirtyRef.current = false;
      blockedRef.current = false;
      writeStored(planId, null);
      setPlan(fresh.plan);
      setSavedAt(fresh.plan.updatedAt);
      setErrorText(null);
      setState("salvo");
    },
    [planId],
  );

  // Versão mais nova do servidor (outra aba, meta, medida, publicação): entra se não há nada local.
  useEffect(() => {
    if (server.revision > revisionRef.current && !dirtyRef.current && !savingRef.current) adopt(server);
  }, [server, adopt]);

  // Rascunho restaurado da aba: grava logo.
  useEffect(() => {
    if (initial.restored) schedule(0);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [initial.restored, schedule]);

  // Fechar ou recarregar com alteração pendente: o navegador pergunta antes.
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (dirtyRef.current) e.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  return {
    plan,
    state,
    savedAt,
    errorText,
    /** Revisão que a tela conhece (para metas e publicação, depois de `flush`). */
    revision: () => revisionRef.current,
    edit,
    flush,
    adopt,
    retry: () => runRef.current(),
  };
}
