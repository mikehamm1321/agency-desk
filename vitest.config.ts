import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "tests/golden/**/*.test.ts", "tests/security/**/*.test.ts", "tools/*/test/**/*.test.ts"],
    environment: "node",
    // PDF rendering, the form generator and Postgres tests are CPU-heavy; with parallel workers on 4 CPUs a cold first
    // run could pass the 5 s default. Assertions are unchanged; only the time limit is longer.
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // Tests never call paid APIs: the reader runs on recorded replies (packages/extract).
    env: { ANTHROPIC_API_KEY: "" },
  },
});
