// Re-runs the legacy code through the harness and checks it still gives the golden JSON (AD-010).
// Catches drift in the harness, in the grid, and in legacy/ itself (the files' hashes are pinned too).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QuoteAnswers } from "../../packages/core/src/contracts/quote.ts";
import { DESK_GOLDEN, QUOTE_GOLDEN, buildDeskGolden, buildQuoteGolden, goldenView, serialize } from "./build.ts";
import {
  DESK_HELPERS, decode, legacyDesk, legacyDeskPages, legacyQuote, outcome, sha256Of, type DeskHelper, type DeskPage, type Lang,
} from "./harness.ts";

const text = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

interface QuoteFile {
  source: { file: string; sha256: string };
  count: number;
  coverage: Array<{ line: string; missing: number }>;
  cases: Array<{ id: string; lang: Lang; answers: { line: string } & Record<string, unknown>; out: unknown }>;
}
interface DeskFile {
  sources: Record<string, string>;
  helpers: Record<string, { pages: DeskPage[]; sameSource: boolean; outputsDiffer: number }>;
  differences: unknown[];
  cases: Array<{ helper: DeskHelper; args: unknown[]; out?: unknown; outByPage?: Record<string, unknown> }>;
}

const quote = JSON.parse(text(QUOTE_GOLDEN)) as QuoteFile;
const desk = JSON.parse(text(DESK_GOLDEN)) as DeskFile;

describe("legacy quote calculator", () => {
  it("is the same legacy file the golden JSON was made from", () => {
    expect(sha256Of(quote.source.file)).toBe(quote.source.sha256);
  });

  it("has 500+ cases, all valid QuoteAnswers, with no coverage gaps", () => {
    expect(quote.cases.length).toBe(quote.count);
    expect(quote.count).toBeGreaterThanOrEqual(500);
    for (const c of quote.cases) expect(QuoteAnswers.safeParse(c.answers).success, c.id).toBe(true);
    expect(quote.coverage.filter((r) => r.missing > 0)).toEqual([]);
  });

  const lines = [...new Set(quote.cases.map((c) => c.answers.line))];
  it.each(lines)("%s: the harness still gives every golden answer", (line) => {
    for (const c of quote.cases.filter((x) => x.answers.line === line)) {
      expect(goldenView(legacyQuote(c.answers, c.lang)), c.id).toEqual(c.out);
    }
  });

  it("shows three carriers, cheapest first, as whole dollars on a $5 grid", () => {
    const r = legacyQuote({ line: "auto", zip: "95076", cars: 1, age: "25", record: "clean", cov: "full", miles: "mid" }, "en");
    expect(r.carriers.map((c) => c.dollars)).toEqual([200, 215, 235]);
    expect(r.raw).toEqual({ yearly: 2600 });
    expect(r.period).toBe("month");
  });

  it("rebuilds byte for byte", () => {
    expect(serialize(buildQuoteGolden(), "cases")).toBe(text(QUOTE_GOLDEN));
  });
});

describe("legacy desk helpers", () => {
  it("are the same legacy pages the golden JSON was made from", () => {
    for (const [file, sha] of Object.entries(desk.sources)) expect(sha256Of(file), file).toBe(sha);
  });

  it("cover every shared helper", () => {
    for (const name of DESK_HELPERS) expect(desk.cases.some((c) => c.helper === name), name).toBe(true);
  });

  it.each(DESK_HELPERS.map((h) => [h]))("%s: every page copy still gives the golden answer", (name) => {
    const info = desk.helpers[name];
    expect(info).toBeDefined();
    for (const c of desk.cases.filter((x) => x.helper === name)) {
      for (const page of info?.pages ?? []) {
        const fn = legacyDeskPages[page][name];
        expect(fn, `${page}.${name}`).toBeTypeOf("function");
        const want = c.outByPage ? c.outByPage[page] : c.out;
        expect(outcome(fn as (...a: unknown[]) => unknown, decode(c.args) as unknown[]), `${page}.${name}(${JSON.stringify(c.args)})`).toEqual(want);
      }
    }
  });

  it("legacyDesk calls the first page's copy", () => {
    expect(legacyDesk.formatCents(123456)).toBe("$1,234.56");
    expect(legacyDesk.toCents("(450.00)")).toBe(-45000);
    expect(legacyDesk.addBusinessDays("2026-11-25", 1)).toBe("2026-11-30");
  });

  it("rebuilds byte for byte", () => {
    expect(serialize(buildDeskGolden(), "cases")).toBe(text(DESK_GOLDEN));
  });
});
