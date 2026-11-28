// Builds the golden JSON for the legacy quote calculator and desk helpers, deterministically (no clock, no random).
// scripts/golden-quote.mjs and scripts/golden-desk.mjs write or --check the output; legacy.test.ts re-runs it.
import { QuoteAnswers } from "../../packages/core/src/contracts/quote.ts";
import {
  DESK_HELPERS, DESK_PAGES, QUOTE_FILE, deskFile, encode, helperPages, legacyDeskPage, legacyQuote, legacyQuoteModel,
  outcome, sha256Of, type DeskHelper, type Lang, type LegacyQuoteResult,
} from "./harness.ts";

type Dict = Record<string, unknown>;
type Question = { k: string; t: string; v?: unknown; min?: number; max?: number; step?: number; o?: Dict };

export const QUOTE_GOLDEN = "tests/golden/quote.golden.json";
export const DESK_GOLDEN = "tests/golden/desk.golden.json";
const DEFAULT_ZIP = "95076";

/** One case per line inside "cases", the rest pretty: valid JSON, small diffs. */
export function serialize(obj: Dict, listKey: string): string {
  const { [listKey]: list, ...head } = obj;
  const top = JSON.stringify(head, null, 2).replace(/\n}$/, "");
  const rows = (list as unknown[]).map((c) => "    " + JSON.stringify(c)).join(",\n");
  return `${top},\n  "${listKey}": [\n${rows}\n  ]\n}\n`;
}

// ------------------------------------------------------------------ quote grid

const rangeCount = (q: Question) => Math.floor(((q.max ?? 0) - (q.min ?? 0)) / (q.step ?? 1)) + 1;

/** Every value the demo's form can take for a question; numbers sampled when the range is long. */
function allValues(q: Question): unknown[] {
  if (q.t === "zip") return ["00000", DEFAULT_ZIP, "99999"];
  if (q.o) return Object.keys(q.o);
  const min = q.min ?? 0, max = q.max ?? 0, step = q.step ?? 1;
  const count = rangeCount(q);
  if (count <= 80) return Array.from({ length: count }, (_, i) => min + i * step);
  // Long ranges (workers' comp payroll): ends, the default, and the points where the yearly minimum stops applying.
  const picks = [min, min + step, 25, 30, 40, 45, 50, 55, 60, 100, 160, 165, 170, 295, 300, 305, 500, 1000, 2500, max - step, max, Number(q.v)];
  return [...new Set(picks)].filter((n) => n >= min && n <= max && (n - min) % step === 0).sort((a, b) => a - b);
}

/** The values used when a question is paired with another: every option, or min / default / max. */
function pairValues(q: Question): unknown[] {
  if (q.o) return Object.keys(q.o);
  return [...new Set([q.min, Number(q.v), q.max])];
}

function defaults(line: string, qs: Question[]): Dict {
  const a: Dict = { line };
  for (const q of qs) a[q.k] = q.t === "zip" ? DEFAULT_ZIP : q.t === "num" ? Number(q.v) : String(q.v);
  return a;
}

/** What the golden file keeps of a legacy result: every number and the factors; not the carrier blurbs or the ticket text. */
export function goldenView(r: LegacyQuoteResult): unknown {
  const { carriers, summary: _summary, ...rest } = r;
  void _summary;
  return { ...rest, carriers: carriers.map(({ blurb: _blurb, ...c }) => { void _blurb; return c; }) };
}

export interface QuoteCase { id: string; lang: Lang; answers: Dict; kind: "default" | "single" | "pair"; out: unknown }

export function quoteCases(): QuoteCase[] {
  const { Q, TYPES } = legacyQuoteModel();
  const out: QuoteCase[] = [];
  const seen = new Set<string>();
  const add = (line: string, answers: Dict, lang: Lang, kind: QuoteCase["kind"]) => {
    const key = JSON.stringify([answers, lang]);
    if (seen.has(key)) return;
    seen.add(key);
    const parsed = QuoteAnswers.safeParse(answers);
    if (!parsed.success) throw new Error(`grid case not valid QuoteAnswers: ${key}: ${parsed.error.message}`);
    out.push({ id: "", lang, answers, kind, out: null });
  };
  for (const { id: line } of TYPES) {
    const qs = (Q[line] ?? []) as unknown as Question[];
    const base = defaults(line, qs);
    for (const lang of ["en", "es"] as const) add(line, base, lang, "default");
    // one question at a time, every value, in both languages
    for (const q of qs) for (const v of allValues(q)) for (const lang of ["en", "es"] as const) add(line, { ...base, [q.k]: v }, lang, "single");
    // every pair of price-moving questions, all combinations; languages alternate
    const moving = qs.filter((q) => q.t !== "zip");
    let n = 0;
    for (let i = 0; i < moving.length; i++) {
      for (let j = i + 1; j < moving.length; j++) {
        const qi = moving[i] as Question, qj = moving[j] as Question;
        for (const vi of pairValues(qi)) for (const vj of pairValues(qj)) add(line, { ...base, [qi.k]: vi, [qj.k]: vj }, n++ % 2 ? "es" : "en", "pair");
      }
    }
    // a sampled long range (payroll) against every option of each choice question, so each minimum boundary is hit
    for (const qn of moving.filter((q) => q.t === "num" && allValues(q).length < rangeCount(q))) {
      for (const qo of moving.filter((q) => q.o)) {
        for (const vo of Object.keys(qo.o ?? {})) for (const vn of allValues(qn)) add(line, { ...base, [qo.k]: vo, [qn.k]: vn }, n++ % 2 ? "es" : "en", "pair");
      }
    }
  }
  const perLine = new Map<string, number>();
  for (const c of out) {
    const line = String(c.answers.line);
    const k = (perLine.get(line) ?? 0) + 1;
    perLine.set(line, k);
    c.id = `${line}-${String(k).padStart(3, "0")}`;
    c.out = goldenView(legacyQuote(c.answers as { line: string } & Dict, c.lang));
  }
  return out;
}

export interface QuoteCoverageRow { line: string; cases: number; en: number; es: number; options: string; ends: string; pairs: string; missing: string[] }

export function quoteCoverage(cases: QuoteCase[]): QuoteCoverageRow[] {
  const { Q, TYPES } = legacyQuoteModel();
  return TYPES.map(({ id: line }) => {
    const qs = (Q[line] ?? []) as unknown as Question[];
    const mine = cases.filter((c) => c.answers.line === line);
    const has = (k: string, v: unknown) => mine.some((c) => String(c.answers[k]) === String(v));
    const missing: string[] = [];
    let opt = 0, optHit = 0, ends = 0, endsHit = 0;
    for (const q of qs) {
      const wanted = q.o ? Object.keys(q.o) : [];
      for (const v of wanted) { opt++; if (has(q.k, v)) optHit++; else missing.push(`${q.k}=${v}`); }
      if (q.t === "num") for (const v of [q.min, q.max]) { ends++; if (has(q.k, v)) endsHit++; else missing.push(`${q.k}=${v}`); }
      if (q.t === "zip") for (const v of ["00000", "99999"]) { ends++; if (has(q.k, v)) endsHit++; else missing.push(`${q.k}=${v}`); }
    }
    const moving = qs.filter((q) => q.t !== "zip");
    let pairs = 0, pairsHit = 0;
    for (let i = 0; i < moving.length; i++) for (let j = i + 1; j < moving.length; j++) {
      const qi = moving[i] as Question, qj = moving[j] as Question;
      for (const vi of pairValues(qi)) for (const vj of pairValues(qj)) {
        pairs++;
        if (mine.some((c) => String(c.answers[qi.k]) === String(vi) && String(c.answers[qj.k]) === String(vj))) pairsHit++;
        else missing.push(`${qi.k}=${vi}&${qj.k}=${vj}`);
      }
    }
    return {
      line, cases: mine.length, en: mine.filter((c) => c.lang === "en").length, es: mine.filter((c) => c.lang === "es").length,
      options: `${optHit}/${opt}`, ends: `${endsHit}/${ends}`, pairs: `${pairsHit}/${pairs}`, missing,
    };
  });
}

export function buildQuoteGolden(): Dict {
  const cases = quoteCases();
  const coverage = quoteCoverage(cases);
  return {
    about: "Golden outputs of the legacy quote calculator (AD-010). Regenerate: node scripts/golden-quote.mjs. Dollars are what the demo shows (rounded to $5); cents = dollars x 100; raw is price() unrounded.",
    source: { file: QUOTE_FILE, sha256: sha256Of(QUOTE_FILE) },
    count: cases.length,
    coverage: coverage.map(({ missing, ...row }) => ({ ...row, missing: missing.length })),
    cases,
  };
}

// ------------------------------------------------------------------ desk grid

const DATES = [
  "2026-01-01", "2026-01-30", "2026-01-31", "2026-02-01", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-31",
  "2026-04-30", "2026-06-30", "2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27",
  "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01",
  "2027-01-02", "2027-01-04", "2028-02-28", "2028-02-29", "2028-03-01", "2024-02-29", "2100-02-28", "2000-02-29",
];
// a smaller set for the pairwise date helpers (weekdays, weekends, holidays, month and year ends, leap day)
const PAIR_DATES = [
  "2026-01-30", "2026-02-27", "2026-02-28", "2026-03-02", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-28",
  "2026-11-30", "2026-12-24", "2026-12-31", "2027-01-01", "2027-01-04", "2028-02-28", "2028-02-29", "2028-03-01",
];

const RULES = [
  { id: 1, source: "KBK", product: "Commercial Auto", rateBps: 1000 },
  { id: 2, source: "AmWins", product: "Any", rateBps: 1000 },
  { id: 3, source: "BTIS", product: "Any", rateBps: 1500 },
  { id: 4, source: "BTIS", product: "Surety Bond", aliases: ["bond", "Contractor License Bond"], bondType: "License", rateBps: 2000 },
  { id: 5, source: "BTIS", product: "Surety Bond", bondType: "Performance", rateBps: 2500, effectiveFrom: "2026-01-01" },
  { id: 6, source: "Novatae Insurance Services", product: "General Liability", aliases: ["GL", "CGL"], rateBps: 1250, effectiveFrom: "2026-01-01", effectiveTo: "2026-12-31" },
  { id: 7, source: "Novatae", product: "General Liability", rateBps: 1100, effectiveTo: "2025-12-31" },
  { id: 8, source: "Western Wholesale", product: "Garage", rateBps: 1200 },
  { id: 9, source: "Western Wholesale", product: "garage", rateBps: 1300 },
  { id: 10, source: "Coastal", product: "Workers Comp", rateBps: 800, active: false },
  { id: 11, source: "Coastal", product: "Any", rateBps: 500 },
  { id: 12, source: "Pacific & Sons Co.", product: "Excess", rateBps: 1750 },
];

const NAMES = [
  "", null, undefined, 0, "Any", "ANY", " any ", "Commercial Auto", "commercial-auto", "Commercial  Auto!", "GL", "CGL",
  "Novatae Insurance Services", "Novatae Ins. Svcs", "AmWins Group, LLC", "AmWins Group LLC", "Pacific & Sons Co.",
  "Pacific and Sons", "Co-op Insurance Co", "Corp of America Inc", "ÁBC Seguros", "Seguros ÁBC", "BTIS", "btis inc",
  "Inc", "insurance", "Services Group", "Surety Bond", "bond", "Contractor License Bond", "Workers' Comp", "Workers Comp",
  "Garage", "garage", "12 Trucks Inc.", "A&B", "a & b", "x_y-z", "Excess", "Western Wholesale",
];

function money(): Array<[DeskHelper, unknown[][]]> {
  const toCents: unknown[] = [
    null, undefined, "", 0, -0, 1, 0.01, 0.015, 0.005, 0.1, 0.5, 1.005, 1.255, 2.675, 10.235, -0.01, -1.005, -2.5,
    123456789.125, 1e15, 1e21, Number.MAX_SAFE_INTEGER, NaN, Infinity, -Infinity, true, {}, [],
    "0", "0.00", "0.01", "0.1", ".5", "5.", "1.234", "1234.5", "$1,234.56", "1,234.56", "$ 1 234.56", " 12 ", "-5", "-$5",
    "$-5", "(450.00)", "($450.00)", "(-5)", "-(5)", "--5", "+5", "1e3", "abc", "$", "()", "1,2,3", "007", "99999999999.99",
    "9007199254740993", "-0", "-0.00", "12.5%", "\t3.10\n",
  ];
  const formatCents: unknown[] = [
    null, undefined, 0, -0, 1, -1, 5, 9, 10, 99, 100, 101, -100, 999, 1000, 12345, 100000, 123456, 99999999, 100000000,
    -123456789, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER, 1e21, 5.5, 150.25, -0.5, NaN, Infinity, "123", "-5",
  ];
  const toBps: unknown[] = [
    null, undefined, "", 0, 15, 12.5, 0.1, 0.01, 0.001, 100, 1e21, "15%", "15", "12.5", "12.55", "12.555", "0", "0%", "100%",
    " 7 %", "7 . 5", "-5", "abc", "1e2", "1,000", ".5", "5.", "%", "10.10%", "0.05",
  ];
  const formatBps: unknown[] = [null, undefined, 0, 1, 5, 9, 10, 50, 99, 100, 101, 110, 125, 150, 1000, 1250, 1500, 1505, 1550, 10000, 12345, -1, -50, -150, 12.5, NaN];
  const bases: unknown[] = [null, -1, 0, 1, 2, 3, 5, 50, 99, 100, 12345, 99999999, 1e12, 0.5, "100"];
  const rates: unknown[] = [null, 0, 1, 4999, 5000, 5001, 1000, 1250, 1500, 10000, 15000, -100];
  const commission: unknown[][] = [];
  for (const b of bases) for (const r of rates) commission.push([b, r]);
  return [
    ["toCents", toCents.map((v) => [v])],
    ["formatCents", formatCents.map((v) => [v])],
    ["toBps", toBps.map((v) => [v])],
    ["formatBps", formatBps.map((v) => [v])],
    ["commissionFromRate", commission],
  ];
}

function dates(): Array<[DeskHelper, unknown[][]]> {
  const addDays: unknown[][] = [];
  for (const d of DATES) for (const n of [-366, -365, -31, -1, 0, 1, 2, 28, 29, 30, 31, 365, 366]) addDays.push([d, n]);
  for (const d of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-1-5", "abc"]) addDays.push([d, 1]);
  const daysBetween: unknown[][] = [];
  for (const a of PAIR_DATES) for (const b of PAIR_DATES) daysBetween.push([a, b]);
  daysBetween.push(["2026-01-01", "2027-01-01"], ["2028-01-01", "2029-01-01"], ["2026-02-30", "2026-03-02"], ["abc", "2026-01-01"]);
  const addBusinessDays: unknown[][] = [];
  for (const d of DATES) for (const n of [-1, 0, 1, 2, 3, 5, 10, 20]) addBusinessDays.push([d, n]);
  addBusinessDays.push(["2026-01-01", 260], ["2026-11-25", 1.5], ["2026-11-25", 0.5]);
  const businessDaysBetween: unknown[][] = [];
  for (const a of PAIR_DATES) for (const b of PAIR_DATES) businessDaysBetween.push([a, b]);
  businessDaysBetween.push(["2026-01-01", "2027-01-01"], ["2026-01-01", "2026-1-5"], ["abc", "2026-01-01"]);
  return [["addDays", addDays], ["daysBetween", daysBetween], ["addBusinessDays", addBusinessDays], ["businessDaysBetween", businessDaysBetween]];
}

function commission(): Array<[DeskHelper, unknown[][]]> {
  const productRules = [
    { product: "Any" }, { product: "any " }, { product: "Commercial Auto" }, { product: "Surety Bond", aliases: ["bond", "Contractor License Bond"] },
    { product: "General Liability", aliases: ["GL", "CGL"] }, { product: "" }, { product: "Insurance Services" }, { product: "Workers' Comp", aliases: [] },
  ];
  const products: unknown[] = ["Commercial Auto", "commercial auto inc", "Surety bond", "BOND", "contractor license bond", "GL", "cgl", "General-Liability",
    "Workers Comp", "Workers' Comp", "", null, undefined, "Insurance", "Any"];
  const productMatches: unknown[][] = [];
  for (const r of productRules) for (const p of products) productMatches.push([r, p]);
  const effRules = [{}, { effectiveFrom: "2026-01-01" }, { effectiveTo: "2026-12-31" }, { effectiveFrom: "2026-01-01", effectiveTo: "2026-12-31" }, { effectiveFrom: "", effectiveTo: "" }];
  const effDates: unknown[] = [undefined, null, "", "2025-12-31", "2026-01-01", "2026-06-15", "2026-12-31", "2027-01-01", "2026-1-5", "2026-12-31T23:00"];
  const inEffect: unknown[][] = [];
  for (const r of effRules) for (const d of effDates) inEffect.push([r, d]);
  const queries: unknown[] = [];
  const sources = ["KBK", "kbk inc", "AmWins", "AmWins Group", "BTIS", "Novatae", "Novatae Insurance Services", "Western Wholesale", "Coastal", "Pacific and Sons", "Nobody"];
  const prods = ["Commercial Auto", "General Liability", "GL", "Surety Bond", "bond", "Garage", "Workers Comp", "Excess", ""];
  for (const source of sources) for (const product of prods) queries.push({ source, product, effectiveDate: "2026-06-15" });
  for (const bondType of [undefined, "", "License", "license", "Performance", "Bid"]) for (const effectiveDate of [undefined, "2025-06-01", "2026-06-15"]) {
    queries.push({ source: "BTIS", product: "Surety Bond", bondType, effectiveDate });
  }
  for (const effectiveDate of [undefined, "", "2025-12-31", "2026-01-01", "2026-12-31", "2027-01-01"]) queries.push({ source: "Novatae", product: "GL", effectiveDate });
  const findRule: unknown[][] = queries.map((q) => [RULES, q]);
  findRule.push([[], { source: "KBK", product: "Commercial Auto" }]);
  return [
    ["normalizeName", NAMES.map((v) => [v])],
    ["productMatches", productMatches],
    ["inEffect", inEffect],
    ["findRule", findRule],
  ];
}

function triage(): Array<[DeskHelper, unknown[][]]> {
  const sub = (carrier: string, extra: Dict) => ({ type: "submission", result: "quoted", carrier, ...extra });
  const c = (expiring: unknown, offer: unknown, extra: Dict = {}) => ({
    ...(expiring === undefined ? {} : { expiring: { carrier: "KBK", total: expiring } }),
    ...(offer === undefined ? {} : { offer: { total: offer } }),
    tasks: [], ...extra,
  });
  const cases: unknown[] = [
    c(undefined, undefined, { isNew: true }),
    c("$5,000.00", undefined, { nonRenewed: true }),
    c("$5,000.00", "$6,000.00", { nonRenewed: true }),
    c("$1,000.00", undefined),
    c(undefined, "$1,000.00"),
  ];
  for (const offer of ["$900.00", "$999.99", "$1,000.00", "$1,000.01", "$1,099.99", "$1,099.94", "$1,099.95", "$1,100.00", "$1,100.01", "$1,100.04", "$1,100.05", "$1,100.10", "$1,500.00", "$2,000.00", "$0.00", "abc", 1100]) {
    cases.push(c("$1,000.00", offer));
  }
  cases.push(c("$0.00", "$100.00"), c("$200.00", "$200.01"), c("$200.00", "$199.99"), c("(500)", "600"));
  cases.push(c("$1,000.00", "$1,200.00", { decision: "reshop" }), c("$1,000.00", "$1,050.00", { decision: "renew" }));
  cases.push(c("$1,000.00", "$1,200.00", {
    tasks: [
      sub("AmWins", { quote: { total_cost: "$1,150.00", premium: "$1,000.00" } }),
      sub("BTIS", { quote: { premium: "1,080.50" } }),
      sub("Novatae", { premiumCents: 108050 }),
      sub("Western", { quote: { total_cost: "n/a" }, premiumCents: 99000 }),
      sub("Coastal", {}),
      { type: "submission", result: "declined", carrier: "KBK", premiumCents: 50000 },
      { type: "loss_run", result: "quoted", carrier: "KBK", premiumCents: 40000 },
    ],
  }));
  cases.push(c("$1,000.00", "$1,050.00", { tasks: [sub("A", { premiumCents: 120000 }), sub("B", { premiumCents: 120000 })] }));
  cases.push(c(undefined, undefined, { isNew: true, tasks: [sub("A", { premiumCents: 120000 })] }));
  return [["triage", cases.map((v) => [v])]];
}

export function deskCases(): Array<[DeskHelper, unknown[][]]> {
  return [...money(), ...dates(), ...commission(), ...triage()];
}

export interface DeskCase { args: unknown; out?: unknown; outByPage?: Record<string, unknown> }

export function buildDeskGolden(): Dict {
  const boxes = Object.fromEntries(DESK_PAGES.map((p) => [p, legacyDeskPage(p)]));
  const helpers: Dict = {};
  const differences: Dict[] = [];
  const cases: Dict[] = [];
  for (const [name, grid] of deskCases()) {
    const pages = helperPages(name);
    const sources = pages.map((p) => boxes[p]?.source[name] ?? "");
    const sameSource = sources.every((s) => s === sources[0]);
    let outputsDiffer = 0;
    for (const args of grid) {
      const outs = pages.map((p) => JSON.stringify(outcome(boxes[p]?.helpers[name] as (...a: unknown[]) => unknown, structuredClone(args))));
      const row: Dict = { helper: name, args: encode(args) };
      if (outs.every((o) => o === outs[0])) row.out = JSON.parse(outs[0] ?? "null");
      else { outputsDiffer++; row.outByPage = Object.fromEntries(pages.map((p, i) => [p, JSON.parse(outs[i] ?? "null")])); }
      cases.push(row);
    }
    helpers[name] = { pages, sameSource, cases: grid.length, outputsDiffer };
    if (!sameSource) differences.push({ helper: name, kind: "source", pages, note: "page copies are not the same text" });
    if (outputsDiffer) differences.push({ helper: name, kind: "outputs", pages, cases: outputsDiffer });
  }
  const holidayPages = DESK_PAGES.filter((p) => boxes[p]?.holidays);
  const holidays = holidayPages.map((p) => JSON.stringify(boxes[p]?.holidays));
  if (!holidays.every((h) => h === holidays[0])) differences.push({ helper: "HOLIDAYS", kind: "source", pages: holidayPages });
  for (const name of DESK_HELPERS) if (!cases.some((c) => c.helper === name)) throw new Error(`no cases for ${name}`);
  return {
    about: "Golden outputs of the legacy desk helpers (AD-010), run from each page's own copy. Regenerate: node scripts/golden-desk.mjs. Values JSON can't hold are {\"$\": \"undefined\" | \"NaN\" | \"Infinity\" | \"-Infinity\" | \"-0\"}; a throw is {\"$throws\": \"Name: message\"}. out = every page that carries the helper gave this; outByPage = the copies disagree.",
    sources: Object.fromEntries(DESK_PAGES.map((p) => [deskFile(p), sha256Of(deskFile(p))])),
    constants: {
      HOLIDAYS: Object.fromEntries(holidayPages.map((p) => [p, boxes[p]?.holidays])),
      RESHOP_BPS: Object.fromEntries(DESK_PAGES.filter((p) => boxes[p]?.reshopBps !== null).map((p) => [p, boxes[p]?.reshopBps])),
      reshopRule: "triage(): re-shop (tone warn) when the offer is up more than RESHOP_BPS basis points, strictly greater; pctBps rounds with Math.round",
    },
    helpers,
    differences,
    count: cases.length,
    cases,
  };
}
