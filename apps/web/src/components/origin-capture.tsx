"use client";

import { useEffect } from "react";
import { captureOrigin } from "@/lib/analytics/origin";
import { PUBLIC_PAGES } from "@/lib/site";

/** Guarda as UTMs da URL ao entrar por uma página pública (a landing, o cadastro, a entrada e as páginas legais). */
export function OriginCapture() {
  useEffect(() => {
    if ((PUBLIC_PAGES as readonly string[]).includes(window.location.pathname)) captureOrigin(window.location.search);
  }, []);
  return null;
}
