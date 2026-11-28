// Runs the legacy demo JavaScript itself (not a rewrite) in a Node vm sandbox.
//   legacyQuote(answers, lang)       what legacy/quote/index.html shows for those answers
//   legacyDesk.<helper>(...)         the desk helpers (first page that carries each one)
//   legacyDeskPages.<page>.<helper>  each page's own copy, for comparing copies
// The code is cut out of the legacy files by text between known markers; the files are never edited.
// Used by scripts/golden-quote.mjs, scripts/golden-desk.mjs, tests/golden/legacy.test.ts and the AD-020 port tests.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const ROOT = new URL("../../", import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, ROOT), "utf8");

export const QUOTE_FILE = "legacy/quote/index.html";
export const DESK_PAGES = ["renewals", "service", "bills"] as const;
export type DeskPage = (typeof DESK_PAGES)[number];
export const deskFile = (page: DeskPage) => `legacy/desk/split/${page}.html`;

export function sha256Of(rel: string): string {
  return createHash("sha256").update(readFileSync(new URL(rel, ROOT))).digest("hex");
}

/** Text from `start` (included) up to `end` (excluded). Each marker must occur exactly once after the previous point. */
function cut(src: string, start: string, end: string, file: string): string {
  const i = src.indexOf(start);
  if (i < 0 || src.indexOf(start, i + 1) >= 0) throw new Error(`${file}: marker not found once: ${start}`);
  const j = src.indexOf(end, i + start.length);
  if (j < 0) throw new Error(`${file}: end marker not found: ${end}`);
  return src.slice(i, j);
}

// ------------------------------------------------------------------ quote calculator

export type Lang = "en" | "es";
type Dict = Record<string, unknown>;

export interface LegacyCarrier {
  carrier: string;
  /** whole dollars as shown (already rounded to $5 by the demo) */
  dollars: number;
  cents: number;
  period: "month" | "event";
  lowest: boolean;
  blurb: string;
}

export interface LegacyQuoteResult {
  label: string;
  period: "month" | "event";
  /** event lines only: the days the event price covers */
  days: number | null;
  unit: string;
  big: string;
  sub: string;
  range: { low: number; high: number };
  yearRange: { low: number; high: number } | null;
  carriers: LegacyCarrier[];
  why: string[];
  summary: string;
  /** price() output: unrounded yearly dollars, or the event price and days */
  raw: { yearly?: number; event?: number; days?: number };
}

interface QuoteSandbox {
  run: (type: string, answers: Dict, lang: Lang) => { els: Record<string, { textContent: string; innerHTML: string }>; summary: string; raw: Dict };
  model: { Q: Record<string, Array<Dict>>; TYPES: Array<{ id: string; g: string }>; CARRIERS: Array<Dict> };
}

let quoteBox: QuoteSandbox | null = null;

function loadQuote(): QuoteSandbox {
  if (quoteBox) return quoteBox;
  const src = read(QUOTE_FILE);
  // RATES, CARRIERS, ICON, TYPES, BIZ, RECORD, Q, T and price()
  const core = cut(src, "  var RATES = {", "  // ------------------------------------------------------------------ state + rendering", QUOTE_FILE);
  // state variables and the small helpers ($, t, esc, L, money, round5)
  const state = cut(src, "  var lang = \"en\", step = 1,", "  function renderSteps() {", QUOTE_FILE);
  // renderQuote() and answerSummary()
  const render = cut(src, "  function renderQuote() {", "  function renderDone() {", QUOTE_FILE);
  const code = `(function () {
  "use strict";
  var __els = {};
  var document = { getElementById: function (id) { return __els[id] || (__els[id] = { textContent: "", innerHTML: "" }); } };
${core}
${state}
${render}
  globalThis.__run = function (ty, ans, lg) {
    type = ty; answers = ans; lang = lg; chosen = 0; __els = {};
    renderQuote();
    return { els: __els, summary: answerSummary(), raw: price(ty, ans) };
  };
  globalThis.__model = { Q: Q, TYPES: TYPES, CARRIERS: CARRIERS };
})();`;
  const ctx = vm.createContext({});
  vm.runInContext(code, ctx, { filename: QUOTE_FILE });
  const g = ctx as unknown as { __run: QuoteSandbox["run"]; __model: QuoteSandbox["model"] };
  quoteBox = { run: g.__run, model: structuredClone(g.__model) };
  return quoteBox;
}

/** The legacy question list and lines, as data (for building input grids). */
export function legacyQuoteModel(): QuoteSandbox["model"] {
  return structuredClone(loadQuote().model);
}

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const dollarsIn = (s: string) => [...s.matchAll(/\$([\d,]+)/g)].map((m) => Number((m[1] ?? "").replace(/,/g, "")));

const OFFER_RE = /<button class="offer" type="button" data-offer="(\d)" aria-pressed="(?:true|false)"><b>(.*?)(<span class="tag">.*?<\/span>)?<\/b><span class="p">\$([\d,]+)<small[^>]*>(.*?)<\/small><\/span><small>(.*?)<\/small><\/button>/g;

/**
 * What the legacy calculator shows for these answers. `answers` is a QuoteAnswers object (with `line`);
 * every value is passed as the string the form would give, exactly as the demo's readAnswers() does.
 */
export function legacyQuote(answers: { line: string } & Dict, lang: Lang): LegacyQuoteResult {
  const box = loadQuote();
  const qs = box.model.Q[answers.line];
  if (!qs) throw new Error(`unknown line ${answers.line}`);
  const a: Dict = {};
  for (const q of qs) {
    const k = String(q.k);
    if (answers[k] === undefined) throw new Error(`missing answer ${k} for ${answers.line}`);
    a[k] = String(answers[k]);
  }
  const r = box.run(answers.line, a, lang);
  const el = (id: string) => r.els[id] ?? { textContent: "", innerHTML: "" };
  const raw = structuredClone(r.raw) as LegacyQuoteResult["raw"];
  const event = raw.event !== undefined;
  const carriers: LegacyCarrier[] = [...el("offers").innerHTML.matchAll(OFFER_RE)].map((m) => {
    const dollars = Number((m[4] ?? "").replace(/,/g, ""));
    return { carrier: unescape(m[2] ?? ""), dollars, cents: dollars * 100, period: event ? "event" : "month", lowest: !!m[3], blurb: unescape(m[6] ?? "") };
  });
  if (carriers.length !== 3) throw new Error(`expected 3 carriers, parsed ${carriers.length}`);
  const big = el("q-big").textContent;
  const sub = el("q-yr").textContent;
  const [low, high] = dollarsIn(big);
  const yr = dollarsIn(sub);
  const unit = event ? sub : sub.split(" · ")[0] ?? "";
  return {
    label: el("q-lbl").textContent,
    period: event ? "event" : "month",
    days: event ? (raw.days ?? null) : null,
    unit,
    big,
    sub,
    range: { low: low ?? NaN, high: high ?? NaN },
    yearRange: event ? null : { low: yr[0] ?? NaN, high: yr[1] ?? NaN },
    carriers,
    why: [...el("why").innerHTML.matchAll(/<li>(.*?)<\/li>/g)].map((m) => unescape(m[1] ?? "")),
    summary: r.summary,
    raw,
  };
}

// ------------------------------------------------------------------ desk helpers

export const DESK_HELPERS = [
  "toCents", "formatCents", "toBps", "formatBps", "commissionFromRate",
  "addDays", "daysBetween", "addBusinessDays", "businessDaysBetween",
  "normalizeName", "productMatches", "inEffect", "findRule", "triage",
] as const;
export type DeskHelper = (typeof DESK_HELPERS)[number];
type Fn = (...args: unknown[]) => unknown;

export interface DeskPageBox {
  helpers: Partial<Record<DeskHelper, Fn>>;
  /** each helper's source text as the page carries it (Function.prototype.toString) */
  source: Partial<Record<DeskHelper, string>>;
  holidays: string[] | null;
  reshopBps: number | null;
}

// Modules inlined into each page, between "// ---- <name> ----" and the next module or section marker.
const MODULES = ["agencybill/money.js", "agencybill/commission.js", "renewals/followups.js"];

function moduleText(src: string, name: string): string | null {
  const start = `\n// ---- ${name} ----\n`;
  const i = src.indexOf(start);
  if (i < 0) return null;
  const rest = src.slice(i + 1);
  const ends = [rest.indexOf("\n// ---- ", 1), rest.indexOf("\n/* =====", 1)].filter((n) => n > 0);
  if (!ends.length) throw new Error(`end of module ${name} not found`);
  return rest.slice(0, Math.min(...ends));
}

const deskBoxes = new Map<DeskPage, DeskPageBox>();

function loadDeskPage(page: DeskPage): DeskPageBox {
  const hit = deskBoxes.get(page);
  if (hit) return hit;
  const file = deskFile(page);
  const src = read(file);
  const parts = MODULES.map((m) => moduleText(src, m)).filter((t): t is string => t !== null);
  // The renewals re-shop rule: the constant and the premium triage that applies it.
  const reshop = src.match(/^const RESHOP_BPS = .*$/m);
  if (reshop) {
    parts.push(reshop[0]);
    parts.push(cut(src, "/* ===== Renewal premium: this year vs. the offer vs. the quotes ===== */", "function triagePanel(c) {", file));
  }
  const names = DESK_HELPERS.map((n) => `${n}: typeof ${n} === "function" ? ${n} : undefined`).join(",\n  ");
  const code = `${parts.join("\n")}
globalThis.__exports = {
  ${names},
  holidays: typeof HOLIDAYS === "undefined" ? null : [...HOLIDAYS],
  reshopBps: typeof RESHOP_BPS === "undefined" ? null : RESHOP_BPS,
};`;
  const ctx = vm.createContext({});
  vm.runInContext(code, ctx, { filename: file });
  const ex = (ctx as unknown as { __exports: Record<string, unknown> }).__exports;
  const box: DeskPageBox = { helpers: {}, source: {}, holidays: (ex.holidays as string[] | null) ?? null, reshopBps: (ex.reshopBps as number | null) ?? null };
  if (box.holidays) box.holidays = [...box.holidays];
  for (const n of DESK_HELPERS) {
    const f = ex[n];
    if (typeof f !== "function") continue;
    box.source[n] = Function.prototype.toString.call(f);
    // Results are cloned into this realm so they compare like ordinary objects.
    box.helpers[n] = (...args: unknown[]) => structuredClone((f as Fn)(...args));
  }
  deskBoxes.set(page, box);
  return box;
}

export function legacyDeskPage(page: DeskPage): DeskPageBox {
  return loadDeskPage(page);
}

export const legacyDeskPages: Record<DeskPage, Partial<Record<DeskHelper, Fn>>> = {
  get renewals() { return loadDeskPage("renewals").helpers; },
  get service() { return loadDeskPage("service").helpers; },
  get bills() { return loadDeskPage("bills").helpers; },
};

/** Pages that carry each helper, in page order. */
export function helperPages(name: DeskHelper): DeskPage[] {
  return DESK_PAGES.filter((p) => loadDeskPage(p).helpers[name] !== undefined);
}

/** Each helper from the first page (renewals, service, bills) that carries it. */
export const legacyDesk = new Proxy({} as Record<DeskHelper, Fn>, {
  get(_t, name: string) {
    const page = helperPages(name as DeskHelper)[0];
    if (!page) throw new Error(`no legacy page carries ${name}`);
    return loadDeskPage(page).helpers[name as DeskHelper];
  },
});

// ------------------------------------------------------------------ JSON encoding of values JSON can't hold

/** undefined, NaN, +-Infinity and -0 become {"$": "..."} so arguments and results survive JSON. */
export function encode(v: unknown): unknown {
  if (v === undefined) return { $: "undefined" };
  if (typeof v === "number") {
    if (Number.isNaN(v)) return { $: "NaN" };
    if (v === Infinity) return { $: "Infinity" };
    if (v === -Infinity) return { $: "-Infinity" };
    if (Object.is(v, -0)) return { $: "-0" };
    return v;
  }
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
  return v;
}

const SPECIAL: Record<string, unknown> = { undefined: undefined, NaN: NaN, Infinity: Infinity, "-Infinity": -Infinity, "-0": -0 };

export function decode(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === "object") {
    const o = v as Dict;
    const keys = Object.keys(o);
    if (keys.length === 1 && keys[0] === "$" && typeof o.$ === "string" && o.$ in SPECIAL) return SPECIAL[o.$];
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, decode(x)]));
  }
  return v;
}

/** Calls a helper and records what came back, or what it threw. */
export function outcome(f: Fn, args: unknown[]): unknown {
  try {
    return encode(f(...args));
  } catch (e) {
    const err = e as { name?: unknown; message?: unknown };
    return { $throws: `${String(err.name)}: ${String(err.message)}` };
  }
}
