import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Em dev o app é aberto em 127.0.0.1 (cookies de auth; ver README). Sem isto o HMR é bloqueado e a página não hidrata.
  allowedDevOrigins: ["127.0.0.1"],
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
