// The calculator's pure helpers, run in Node by Playwright (the app has no unit runner of its own).
import { expect, test } from "@playwright/test";
import { QuoteAnswers } from "../../../packages/core/src/contracts/quote.ts";
import { QUOTE_FACTORS } from "../../../packages/core/src/quote/index.ts";
import { answerProblems, answerSummary, defaultRaw, toAnswers } from "../../../apps/web/src/lib/quote/answers.ts";
import { buildIntake } from "../../../apps/web/src/lib/quote/client.ts";
import { COPY, dollars, parseLanguage } from "../../../apps/web/src/lib/quote/copy.ts";
import { EMBED_HEIGHT_MESSAGE, EMBED_TOP_MESSAGE } from "../../../apps/web/src/lib/quote/embed.ts";
import { handleEstimate } from "../../../apps/web/src/lib/quote/estimate-api.ts";
import { getQuoteOffice, toPublicOffice } from "../../../apps/web/src/lib/quote/offices.ts";
import { LINES, QUESTIONS } from "../../../apps/web/src/lib/quote/questions.ts";
import { stubRequestCount, submitIntake } from "../../../apps/web/src/lib/quote/submit.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { answersFor } from "./helpers.ts";

test("every line's default answers are valid and match the legacy defaults", () => {
  for (const { id } of LINES) expect(QuoteAnswers.safeParse(toAnswers(id, defaultRaw(id))).success, id).toBe(true);
  expect(toAnswers("auto", defaultRaw("auto"))).toEqual({ line: "auto", zip: "95076", cars: 1, age: "25", record: "clean", cov: "full", miles: "mid" });
  expect(toAnswers("life", defaultRaw("life"))).toEqual({ line: "life", lage: 35, sex: "m", amt: "500", term: "20", smoke: "no" });
});

test("number fields become numbers only when they are whole numbers", () => {
  const a = toAnswers("wc", { ...defaultRaw("wc"), emp: " 12 ", pay: "1e3" });
  expect(a.emp).toBe(12);
  expect(Number.isNaN(a.pay)).toBe(true);
});

test("answerProblems points at the fields the server would refuse", () => {
  expect(answerProblems("auto", defaultRaw("auto"))).toEqual([]);
  expect(answerProblems("auto", { ...defaultRaw("auto"), zip: "abc", cars: "0" })).toEqual([{ k: "zip", kind: "zip" }, { k: "cars", kind: "range" }]);
  expect(answerProblems("home", { ...defaultRaw("home"), dwell: "410" })).toEqual([{ k: "dwell", kind: "range" }]);
  expect(answerProblems("gl", { ...defaultRaw("gl"), biz: "" })).toEqual([{ k: "biz", kind: "choice" }]);
});

test("copy covers every line and every factor in both languages, with no em dashes", () => {
  const factors = new Set(Object.values(QUOTE_FACTORS).flat());
  for (const lang of ["en", "es"] as const) {
    const c = COPY[lang];
    for (const { id } of LINES) expect(c.lines[id][0].length).toBeGreaterThan(0);
    for (const f of factors) expect(c.factors[f], `${lang} ${f}`).toBeTruthy();
    expect(JSON.stringify(c)).not.toContain("—");
  }
  for (const { id } of LINES) {
    for (const q of QUESTIONS[id]) if (q.t !== "zip") expect(q.label[0] && q.label[1], `${id}.${q.k}`).toBeTruthy();
  }
  expect(parseLanguage("es")).toBe("es");
  expect(parseLanguage("fr")).toBe("en");
  expect(parseLanguage(undefined)).toBe("en");
});

test("dollars shows whole dollars for $5 steps and cents otherwise", () => {
  expect(dollars(12500)).toBe("$125");
  expect(dollars(123456700)).toBe("$1,234,567");
  expect(dollars(1999)).toBe("$19.99");
  expect(() => dollars(1.5)).toThrow();
});

test("answerSummary reads like the legacy ticket", () => {
  expect(answerSummary(answersFor("auto"), "en")).toBe(
    "Vehicles: 1 · Youngest driver's age: 25 to 64 · Driving record (3 years): Clean · Coverage: Full coverage · Miles a year: 7,500 to 15,000 · ZIP 95076");
  expect(answerSummary(answersFor("life"), "es")).toBe("Edad: 35 · Sexo: Hombre · Monto de cobertura: $500,000 · Plazo: 20 años · ¿Tabaco en los últimos 12 meses?: No");
});

test("only the demo office exists, and its public view carries no rates", () => {
  expect(getQuoteOffice("demo")?.name).toBe("Sample Agency");
  expect(getQuoteOffice("nope")).toBeNull();
  expect(getQuoteOffice("../demo")).toBeNull();
  expect(getQuoteOffice(42)).toBeNull();
  const pub = toPublicOffice(getQuoteOffice("demo")!);
  expect(Object.keys(pub).sort()).toEqual(["carrierNotes", "demo", "licenseLine", "name", "slug"]);
  expect(pub.licenseLine).toBe("");
});

test("handleEstimate refuses before parsing anything big", () => {
  expect(handleEstimate("x".repeat(5000))).toEqual({ status: 413, body: { error: "too_large" } });
  expect(handleEstimate("")).toEqual({ status: 400, body: { error: "invalid_json" } });
});

const intakeInput = {
  requestId: "6f1b0f8e-4f0a-4c3e-9b1a-2d6c8e0f1a2b", office: "demo", answers: answersFor("renters"), chosenCarrier: "Carrier A",
  name: "Alex Sample", phone: "(555) 010-0100", best: "pm" as const, language: "en" as const, turnstileToken: "t",
};

test("buildIntake makes a QuoteIntake from the website, and refuses bad contact details", () => {
  const ok = buildIntake(intakeInput);
  expect(ok.success).toBe(true);
  if (ok.success) {
    expect(ok.data.source).toBe("website");
    expect(ok.data.contact).toEqual({ name: "Alex Sample", phone: "5550100100", best: "pm" });
  }
  const bad = buildIntake({ ...intakeInput, name: " ", phone: "12" });
  expect(bad.success).toBe(false);
  if (!bad.success) expect(bad.error.issues.map((i) => i.path.join(".")).sort()).toEqual(["contact.name", "contact.phone"]);
});

test("the stub submitIntake sends nothing and keeps one request per id", async () => {
  const built = buildIntake(intakeInput);
  if (!built.success) throw new Error("fixture");
  const before = stubRequestCount();
  const [a, b] = await Promise.all([submitIntake(built.data), submitIntake(built.data)]);
  expect(a).toEqual({ ok: true, requestId: intakeInput.requestId, sent: false });
  expect(b).toBe(a);
  expect(stubRequestCount()).toBe(before + 1);
});

test("the embed script listens for the same message names the page sends", () => {
  const js = readFileSync(join(process.cwd(), "apps/web/public/embed/quote.js"), "utf8");
  expect(js).toContain(`"${EMBED_HEIGHT_MESSAGE}"`);
  expect(js).toContain(`"${EMBED_TOP_MESSAGE}"`);
  expect(js).toContain("e.origin !== origin || e.source !== frame.contentWindow");
});
