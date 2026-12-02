// Store de módulo com useSyncExternalStore. Use só a partir de client components.
import { useSyncExternalStore } from "react";
import { createSeed, type SeedKind } from "./seed";
import type { MockDb } from "./types";

const STORAGE_KEY = "nutrindo:demo:v1";
const SESSION_KEY = "nutrindo:session:v1";

let db: MockDb | null = null;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Texto do localStorage que esta aba leu ou gravou por último (para não sobrescrever o de outra aba). */
let lastRaw: string | null = null;
/** Alterações desta aba ainda não gravadas: são reaplicadas sobre o que outra aba gravar no meio-tempo. */
let pending: ((current: MockDb) => MockDb)[] = [];

/** Banco vazio usado no servidor/prerender. O conteúdo real só aparece no cliente (DbGate). */
const SERVER_DB: MockDb = {
  version: 1,
  session: null,
  nutritionist: { name: "", email: "", phone: "", crnRegion: 1, crnNumber: "" },
  settings: { inactivityDays: 3, showNumbersByDefault: true },
  patients: [],
  foods: [],
  plans: [],
  templates: [],
  checkIns: [],
  exports: [],
};

function parse(raw: string | null): MockDb | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MockDb;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.patients)) return parsed;
  } catch {
    // JSON inválido: tratado como ausente.
  }
  return null;
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Sessão desta aba (sessionStorage). `undefined` = a aba ainda não guardou sessão. */
function readTabSession(): MockDb["session"] | undefined {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    return raw === null ? undefined : (JSON.parse(raw) as MockDb["session"]);
  } catch {
    return undefined;
  }
}

function writeTabSession(session: MockDb["session"]): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Bloqueado: a sessão segue só em memória.
  }
}

function load(): MockDb {
  // JSON inválido ou localStorage bloqueado: recomeça com os dados de exemplo.
  lastRaw = readRaw();
  const loaded = parse(lastRaw) ?? createSeed("demo");
  // Ao recarregar, a aba mantém a própria sessão, não a da última aba que gravou o banco.
  const tabSession = readTabSession();
  return tabSession === undefined ? loaded : { ...loaded, session: tabSession };
}

/**
 * Adota o que outra aba gravou, reaplica por cima as alterações desta aba ainda não gravadas e notifica.
 * A sessão continua a desta aba: dá para ter a nutricionista numa aba e o paciente em outra.
 */
function adopt(raw: string | null): void {
  const next = parse(raw);
  if (!next) return;
  lastRaw = raw;
  db = pending.reduce((current, recipe) => recipe(current), db ? { ...next, session: db.session } : next);
  emit();
}

function save(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  // Outra aba gravou depois da nossa última leitura (o evento `storage` pode ainda não ter chegado):
  // junta primeiro, para não sobrescrever o que ela gravou.
  const current = readRaw();
  if (current !== null && current !== lastRaw) adopt(current);
  try {
    const raw = JSON.stringify(db);
    window.localStorage.setItem(STORAGE_KEY, raw);
    lastRaw = raw;
  } catch {
    // Sem espaço ou bloqueado: segue só em memória.
  }
  if (db) writeTabSession(db.session);
  pending = [];
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 150);
}

/** Sincroniza entre abas e grava o que estiver pendente ao sair ou esconder a aba. */
function listenWindow(): void {
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY && e.newValue !== null) adopt(e.newValue);
  });
  const flush = () => {
    if (saveTimer) save();
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

/** Banco atual. No navegador, carrega do localStorage na primeira chamada. */
export function getDb(): MockDb {
  if (typeof window === "undefined") return SERVER_DB;
  if (!db) {
    db = load();
    listenWindow();
  }
  return db;
}

function getServerDb(): MockDb {
  return SERVER_DB;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  for (const l of listeners) l();
}

/** Aplica uma alteração imutável, salva e notifica. */
export function updateDb(recipe: (current: MockDb) => MockDb): void {
  const next = recipe(getDb());
  if (next === db) return;
  db = next;
  pending.push(recipe);
  scheduleSave();
  emit();
}

/** Restaura os dados de exemplo ou começa com conta vazia. */
export function resetDb(kind: SeedKind): void {
  const seeded = createSeed(kind);
  db = seeded;
  pending.push(() => seeded);
  scheduleSave();
  emit();
}

/** O banco inteiro. Derive valores com os seletores fora do hook (nunca selecione dentro dele). */
export function useDb(): MockDb {
  return useSyncExternalStore(subscribe, getDb, getServerDb);
}

const noopSubscribe = () => () => {};

/** true depois de montar no cliente (false no servidor e na hidratação). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/**
 * Id curto e aleatório: "pl-1a2b3c4d". `crypto.randomUUID` só existe em HTTPS e localhost;
 * no celular pela rede local (http://192.168…) usa `getRandomValues`, que existe em qualquer contexto.
 */
export function newId(prefix: string): string {
  if (typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
