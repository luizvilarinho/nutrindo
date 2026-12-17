import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Em dev o app é aberto em 127.0.0.1 (cookies de auth; ver README). Sem isto o HMR é bloqueado e a página não hidrata.
  allowedDevOrigins: ["127.0.0.1"],
  // Cabeçalhos de segurança em todas as respostas. CSP completa fica para depois (o SDK do Mercado Pago
  // carrega scripts e iframes de vários domínios); por ora, só ninguém pode embutir o app em outro site.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
  // Endereço canônico sem "www".
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.nutrindo.app.br" }],
        destination: "https://nutrindo.app.br/:path*",
        permanent: true,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
