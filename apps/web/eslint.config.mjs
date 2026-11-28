import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The legacy desk pages are served as-is until each moves to React (AD-022 adapts their data layer only).
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/desk/**"]),
]);
