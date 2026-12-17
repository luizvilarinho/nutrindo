/** Endereço público do site (URLs absolutas de Open Graph, canônica, sitemap e robots). */
export const PRODUCTION_URL = "https://nutrindo.app.br";

/** Origem do site. Um `APP_URL` mal escrito cai no domínio de produção. */
export function siteUrl(): URL {
  try {
    return new URL(process.env.APP_URL?.trim() || PRODUCTION_URL);
  } catch {
    return new URL(PRODUCTION_URL);
  }
}

/** Páginas públicas que vão para o sitemap (e têm URL canônica). */
export const PUBLIC_PAGES = ["/", "/cadastro", "/entrar", "/termos", "/privacidade", "/termos-do-assinante"] as const;
