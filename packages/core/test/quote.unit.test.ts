// AD-020: the quote engine's own rules: rates are data, money is exact integer cents, no I/O in packages/core.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CarrierEstimate, type QuoteAnswers } from "../src/contracts/quote.ts";
import { DEFAULT_RATE_SETTINGS, assertRateSettings, estimateQuote, priceExact, roundToStep, type RateSettings } from "../src/quote/index.ts";

const auto: QuoteAnswers = { line: "auto", zip: "95076", cars: 1, age: "25", record: "clean", cov: "full", miles: "mid" };
const copy = (): RateSettings => structuredClone(DEFAULT_RATE_SETTINGS);

describe("estimateQuote", () => {
  it("gives three carriers in integer cents on the $5 grid, cheapest flagged", () => {
    const e = estimateQuote(auto);
    expect(e.carriers.map((c) => c.cents)).toEqual([20000, 21500, 23500]);
    expect(e.carriers.map((c) => c.lowest)).toEqual([true, false, false]);
    expect(e.range).toEqual({ lowCents: 20000, highCents: 23500 });
    expect(e.yearRange).toEqual({ lowCents: 242000, highCents: 281000 });
    for (const c of e.carriers) {
      expect(CarrierEstimate.parse({ carrier: c.carrier, cents: c.cents, period: c.period })).toBeTruthy();
      expect(c.cents % 500).toBe(0);
    }
  });

  it("rounds an exact half up, where the demo's floats rounded it down (auto-041)", () => {
    const a: QuoteAnswers = { line: "auto", zip: "95076", cars: 6, age: "25", record: "accident", cov: "full", miles: "mid" };
    const p = priceExact(a);
    expect(p).toEqual({ kind: "year", cents: { n: 1911000n, d: 1n } });
    // the demo's floats: 19109.999999999996
    expect(2600 * 1 * 1.4 * 1 * (1 + 0.85 * 5)).toBeLessThan(19110);
    // $19,110 a year / 12 = $1,592.50 a month for Carrier B: half a $5 step, rounds up
    expect(estimateQuote(a).carriers.map((c) => c.cents)).toEqual([148000, 159500, 172000]);
  });

  it("prices an event for its days, with no year range", () => {
    const e = estimateQuote({ line: "event", zip: "95076", guests: "b", days: 3, alc: "yes" });
    expect(e.period).toBe("event");
    expect(e.days).toBe(3);
    expect(e.yearRange).toBeNull();
    // (180 + 275) * (1 + 0.6 * 2) = 1001 dollars; Carrier B on the $5 grid
    expect(e.carriers[1]?.cents).toBe(100000);
    expect(priceExact({ line: "event", zip: "95076", guests: "b", days: 3, alc: "yes" })).toEqual({ kind: "event", cents: { n: 100100n, d: 1n }, days: 3 });
  });

  it("applies the minimums as data", () => {
    const wc: QuoteAnswers = { line: "wc", zip: "95076", biz: "office", emp: 1, pay: 20 };
    expect(priceExact(wc)).toEqual({ kind: "year", cents: { n: 75000n, d: 1n } });
    const s = copy();
    s.wc.minYearCents = 100000;
    expect(priceExact(wc, s)).toEqual({ kind: "year", cents: { n: 100000n, d: 1n } });
  });

  it("uses the office's own rates, carriers and rounding step", () => {
    const s = copy();
    s.auto.baseYearCents.full = 120000;
    s.carriers = [{ carrier: "Only One", factorBps: 10000 }];
    s.roundToCents = 100;
    const e = estimateQuote(auto, s);
    expect(e.carriers).toEqual([{ carrier: "Only One", cents: 10000, period: "month", lowest: true }]);
    expect(e.range).toEqual({ lowCents: 10000, highCents: 10000 });
  });

  it("ranges from the lowest to the highest carrier factor, whatever the order", () => {
    const s = copy();
    s.carriers = [{ carrier: "High", factorBps: 12000 }, { carrier: "Low", factorBps: 8000 }];
    const e = estimateQuote(auto, s);
    expect(e.carriers.map((c) => [c.carrier, c.lowest])).toEqual([["High", false], ["Low", true]]);
    expect(e.range.lowCents).toBeLessThan(e.range.highCents);
  });

  it("refuses answers the contract refuses", () => {
    expect(() => estimateQuote({ ...auto, cars: 7 } as QuoteAnswers)).toThrow();
    expect(() => estimateQuote({ ...auto, cov: "gold" } as unknown as QuoteAnswers)).toThrow();
  });

  it("refuses rate settings that are not integer cents and basis points", () => {
    const s = copy();
    s.auto.ageBps["16"] = 2.1;
    expect(() => estimateQuote(auto, s)).toThrow(/auto\.ageBps\.16/);
    const t = copy();
    t.roundToCents = 0;
    expect(() => assertRateSettings(t)).toThrow();
    const u = copy();
    u.carriers = [];
    expect(() => assertRateSettings(u)).toThrow();
    expect(() => assertRateSettings(DEFAULT_RATE_SETTINGS)).not.toThrow();
  });

  it("rounds exact fractions half up to the step", () => {
    expect(roundToStep({ n: 1249n, d: 1n }, 500)).toBe(1000);
    expect(roundToStep({ n: 1250n, d: 1n }, 500)).toBe(1500);
    expect(roundToStep({ n: 2501n, d: 2n }, 500)).toBe(1500);
    expect(() => roundToStep({ n: 1n, d: 1n }, 0)).toThrow();
  });
});

// ------------------------------------------------------------------ the package source itself
const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith(".ts") ? [join(dir, d.name)] : []));
// comments are skipped so the rules can be explained in words
const code = (file: string) => readFileSync(file, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");

describe("packages/core source", () => {
  const all = files(SRC);
  const money = all.filter((f) => /[/\\](quote|desk)[/\\]/.test(f) || f.endsWith("money.ts"));

  it("finds the quote and desk modules", () => {
    expect(money.filter((f) => /[/\\]quote[/\\]/.test(f)).length).toBeGreaterThanOrEqual(3);
    expect(money.filter((f) => /[/\\]desk[/\\]/.test(f)).length).toBeGreaterThanOrEqual(4);
  });

  it.each([
    ["parseFloat", /parseFloat/],
    ["a decimal factor (* 0.01, / 1.5)", /[*/]\s*\d*\.\d/],
    ["toFixed", /\.toFixed\(/],
    ["Math.round", /Math\.round\(/],
  ])("has no float money math: %s", (_name, re) => {
    for (const f of money) expect(code(f), f).not.toMatch(re);
  });

  it.each([
    ["node: modules", /from "node:|require\(/],
    ["fetch", /\bfetch\(/],
    ["the clock", /Date\.now\(|new Date\(\)|performance\.now/],
    ["the DOM", /\b(document|window|localStorage)\./],
    ["the environment", /process\.env/],
    ["randomness", /Math\.random/],
  ])("does no I/O: %s", (_name, re) => {
    for (const f of all) expect(code(f), f).not.toMatch(re);
  });
});
