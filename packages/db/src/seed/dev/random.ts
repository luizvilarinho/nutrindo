// PRNG determinístico, relógio no fuso de São Paulo e geradores de id do seed de desenvolvimento.
import { addDays, APP_TIME_ZONE, timeIn, todayIn, toISODateIn } from "@nutrindo/core";

/** mulberry32: mesma semente, mesma sequência. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SEED = 20261201;

export function pick<T>(rand: () => number, list: readonly T[]): T {
  const value = list[Math.floor(rand() * list.length)];
  if (value === undefined) throw new Error("Lista vazia no seed");
  return value;
}

/** Instante (ISO) da hora local "HH:MM" do dia "AAAA-MM-DD" no fuso indicado. */
export function zonedInstant(date: string, time: string, tz: string): string {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const shown = new Date(guess);
  const offset = Date.parse(`${toISODateIn(shown, tz)}T${timeIn(shown, tz)}:00Z`) - guess;
  return new Date(guess - offset).toISOString();
}

/** Relógio do seed: datas relativas a "agora", no dia de São Paulo. */
export type SeedClock = {
  now: Date;
  /** ISO de N dias atrás no horário "HH:MM" de São Paulo (sem horário = agora menos N dias). */
  at: (daysAgo: number, time?: string) => string;
  /** "AAAA-MM-DD" de N dias atrás, no dia de São Paulo. */
  date: (daysAgo: number) => string;
};

export function makeClock(now: Date, tz: string = APP_TIME_ZONE): SeedClock {
  const today = todayIn(tz, now);
  return {
    now,
    at(daysAgo, time) {
      if (!time) return new Date(now.getTime() - daysAgo * 86400000).toISOString();
      return zonedInstant(addDays(today, -daysAgo), time, tz);
    },
    date(daysAgo) {
      return addDays(today, -daysAgo);
    },
  };
}

/** Ids do seed: `uuid` para linhas do banco e ids locais ("it-1") dentro do documento do plano. */
export type SeedIds = {
  uuid: () => string;
  local: (prefix: string) => string;
  /** Token de convite (aleatório no script; fixo nos testes). */
  token: () => string;
};

export function localIdCounter(): (prefix: string) => string {
  let counter = 0;
  return (prefix) => {
    counter += 1;
    return `${prefix}-${counter}`;
  };
}
