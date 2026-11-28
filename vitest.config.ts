import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "tests/golden/**/*.test.ts", "tests/security/**/*.test.ts", "tools/*/test/**/*.test.ts"],
    environment: "node",
    // Tests never call paid APIs: the reader runs on recorded replies (packages/extract).
    env: { ANTHROPIC_API_KEY: "" },
  },
});
