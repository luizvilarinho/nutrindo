"use client";

import { inAppBrowser } from "@nutrindo/core";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Navegador embutido (Instagram, Facebook, WhatsApp) em que a tela está aberta; null no servidor ou fora deles. */
export function useInAppBrowser() {
  return useSyncExternalStore(
    subscribe,
    () => inAppBrowser(navigator.userAgent),
    () => null,
  );
}
