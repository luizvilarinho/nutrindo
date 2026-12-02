import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // Testes contra o Postgres local: dá folga para a conexão inicial.
    testTimeout: 20_000,
  },
});
