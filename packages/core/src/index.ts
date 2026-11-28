// @agency/core: pure TypeScript shared by the app, the reader and the hand-off. No I/O in this package.
export * from "./contracts/index.ts";
export * from "./money.ts";
// Quote rating and desk helpers are subpath exports (`@agency/core/quote`, `@agency/core/desk`): the desk's
// display formatCents ("—" for null) would clash with money.ts's formatCents in one namespace.
