// PRNG determinístico e gerador de ids do seed.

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

let counter = 0;

/** Zera o contador de ids (chamado no início de cada createSeed). */
export function resetSeedIds(): void {
  counter = 0;
}

/** Id determinístico do seed: "it-1", "it-2"... */
export function sid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

/** Relógio do seed: datas relativas a "agora". */
export type SeedClock = {
  now: Date;
  /** ISO de N dias atrás no horário "HH:MM" (sem horário = agora menos N dias). */
  at: (daysAgo: number, time?: string) => string;
  /** "AAAA-MM-DD" de N dias atrás. */
  date: (daysAgo: number) => string;
};

export function makeClock(now: Date): SeedClock {
  const local = (daysAgo: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  return {
    now,
    at(daysAgo, time) {
      if (!time) return new Date(now.getTime() - daysAgo * 86400000).toISOString();
      const d = local(daysAgo);
      const [h, m] = time.split(":").map(Number);
      d.setHours(h, m, 0, 0);
      return d.toISOString();
    },
    date(daysAgo) {
      const d = local(daysAgo);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    },
  };
}

export function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)];
}
