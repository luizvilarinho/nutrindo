import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
