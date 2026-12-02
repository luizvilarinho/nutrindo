"use client";

// O `next` (para onde ir depois de entrar) atravessa o e-mail e o Google pelo localStorage,
// porque o link do e-mail e a volta do Google não carregam a URL original.

const NEXT_KEY = "nutrindo:next";
/** Quem começou o cadastro como nutricionista e foi pelo Google: o /boas-vindas abre no passo do CRN. */
const SIGNUP_AREA_KEY = "nutrindo:signup-area";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // sem localStorage (navegação privada restrita): segue sem lembrar
  }
}

/** Guarda o `next` da URL antes de pedir link ou ir para o Google (null apaga um antigo). */
export function rememberNext(next: string | null): void {
  write(NEXT_KEY, next);
}

/** Lê e apaga o `next` guardado. */
export function takeRememberedNext(): string | null {
  const value = read(NEXT_KEY);
  write(NEXT_KEY, null);
  return value;
}

export function rememberSignupArea(area: "nutritionist" | null): void {
  write(SIGNUP_AREA_KEY, area);
}

export function rememberedSignupArea(): "nutritionist" | null {
  return read(SIGNUP_AREA_KEY) === "nutritionist" ? "nutritionist" : null;
}
