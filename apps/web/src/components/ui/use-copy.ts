"use client";

import { useState } from "react";

/**
 * Copia um texto e marca "copiado" por alguns segundos. O terceiro valor fica `true` quando o
 * navegador não deixa copiar (comum nos navegadores embutidos), para a tela mostrar o texto.
 */
export function useCopy(): [boolean, (text: string) => void, boolean] {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  function copy(text: string) {
    setFailed(false);
    if (!navigator.clipboard) {
      setFailed(true);
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        setCopied(false);
        setFailed(true);
      });
  }
  return [copied, copy, failed];
}
