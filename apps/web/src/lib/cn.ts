/** Junta classes CSS ignorando valores falsos. Não resolve conflitos entre classes. */
export function cn(...parts: Array<string | false | null | undefined | 0>): string {
  return parts.filter(Boolean).join(" ");
}

const DISPLAY = /(?:^|\s)(?:hidden|block|inline|inline-block|flex|inline-flex|grid|inline-grid|contents)(?:\s|$)/;

/** `true` quando `className` traz uma classe de `display` sem prefixo (ex.: `hidden sm:flex`). */
export function hasDisplay(className?: string): boolean {
  return className ? DISPLAY.test(className) : false;
}
