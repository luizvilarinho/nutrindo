"use client";

import type { ReactNode } from "react";
import { useHydrated } from "@/lib/mock/store";

/**
 * Só renderiza o conteúdo depois de montar no cliente (dados do localStorage e datas relativas a hoje).
 * No servidor e no prerender sai o `fallback`.
 */
export function DbGate({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const hydrated = useHydrated();
  return hydrated ? children : fallback;
}
