"use client";

import { acquisitionOriginInputSchema, isOriginFresh, originFromParams, originLabel, type AcquisitionOriginInput } from "@nutrindo/core";

// Origem do cadastro (UTMs do anúncio) guardada no navegador por 30 dias, no localStorage (nada de cookie de
// terceiros). Atravessa o cadastro, o e-mail e o Google até o onboarding, que grava junto da nutricionista.

const ORIGIN_KEY = "nutrindo:origem";

/**
 * Guarda as UTMs da URL (já normalizadas). Sem `utm_source` válido não mexe: vale a última origem não vazia
 * dentro dos 30 dias.
 */
export function captureOrigin(search: string, now = new Date()): void {
  const origin = originFromParams(new URLSearchParams(search), now);
  if (!origin) return;
  try {
    window.localStorage.setItem(ORIGIN_KEY, JSON.stringify(origin));
  } catch {
    // sem localStorage (navegação privada restrita): segue sem origem
  }
}

/** Origem guardada e ainda válida; vencida ou malformada é apagada. */
export function storedOrigin(now = new Date()): AcquisitionOriginInput | null {
  try {
    const raw = window.localStorage.getItem(ORIGIN_KEY);
    if (!raw) return null;
    const parsed = acquisitionOriginInputSchema.safeParse(JSON.parse(raw));
    if (parsed.success && isOriginFresh(new Date(parsed.data.capturedAt), now)) return parsed.data;
    window.localStorage.removeItem(ORIGIN_KEY);
  } catch {
    // JSON inválido ou sem localStorage
  }
  return null;
}

/** `origem` dos eventos do navegador: o `utm_source` guardado ou `direto`. */
export function storedOriginLabel(): string {
  return originLabel(storedOrigin()?.source);
}
