// The calculator's pure helpers, run in Node by Playwright (the app has no unit runner of its own).
import { expect, test } from "@playwright/test";
import { QuoteAnswers } from "../../../packages/core/src/contracts/quote.ts";
import { QUOTE_FACTORS } from "../../../packages/core/src/quote/index.ts";
import { answerProblems, answerSummary, defaultRaw, toAnswers } from "../../../apps/web/src/lib/quote/answers.ts";
import { buildIntake } from "../../../apps/web/src/lib/quote/client.ts";
import { COPY, dollars, languageFromAccept, languageOrNull, officePhone, pageLanguage, parseLanguage, telParts } from "../../../apps/web/src/lib/quote/copy.ts";
import { EMBED_HEIGHT_MESSAGE, EMBED_TOP_MESSAGE } from "../../../apps/web/src/lib/quote/embed.ts";
import { handleEstimate } from "../../../apps/web/src/lib/quote/estimate-api.ts";
import { getQuoteOffice, toPublicOffice } from "../../../apps/web/src/lib/quote/offices.ts";
import { LINES, QUESTIONS } from "../../../apps/web/src/lib/quote/questions.ts";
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
  expect(Object.keys(pub).sort()).toEqual(["carrierNotes", "demo", "licenseLine", "name", "phone", "slug"]);
  expect(pub.licenseLine).toBe("");
  // A made-up number in the range kept for fiction.
  expect(pub.phone).toBe("(555) 010-0100");
});

test("an office phone shows one way and dials as +1, and anything that is not a phone is no phone", () => {
  const demo = { display: "(555) 010-0100", href: "tel:+15550100100" };
  for (const raw of ["(555) 010-0100", "555-010-0100", "555.010.0100", "5550100100", " 1 555 010 0100 ", "+1 (555) 010-0100"]) {
    expect(officePhone(raw), raw).toEqual(demo);
  }
  expect(officePhone("+52 55 1234 5678")).toEqual({ display: "+52 55 1234 5678", href: "tel:+525512345678" });
  for (const raw of [null, undefined, 5550100100, "", "   ", "call us", "555-0100 ext", "123", "javascript:alert(1)", "1".repeat(16)]) {
    expect(officePhone(raw), String(raw)).toBeNull();
  }
});

test("telParts puts a tel: link where the phone is, and leaves a message without a phone as plain text", () => {
  const phone = officePhone("(555) 010-0100");
  for (const lang of ["en", "es"] as const) {
    const text = COPY[lang].errors.sendFailed("Sample Agency", phone!.display);
    const parts = telParts(text, phone);
    expect(parts.filter((p) => typeof p !== "string")).toEqual([{ tel: "tel:+15550100100", text: "(555) 010-0100" }]);
    expect(parts.map((p) => (typeof p === "string" ? p : p.text)).join("")).toBe(text);
    const plain = COPY[lang].errors.sendFailed("Sample Agency", null);
    expect(telParts(plain, null)).toEqual([plain]);
  }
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

// The real intake replaced the stub (AD-031); its coverage is in tests/e2e/intake/lib.spec.ts.

test("the embed script listens for the same message names the page sends", () => {
  const js = readFileSync(join(process.cwd(), "apps/web/public/embed/quote.js"), "utf8");
  expect(js).toContain(`"${EMBED_HEIGHT_MESSAGE}"`);
  expect(js).toContain(`"${EMBED_TOP_MESSAGE}"`);
  expect(js).toContain("e.origin !== origin || e.source !== frame.contentWindow");
});

test("page language: ?lang=, then the cookie, then a link's language, then Accept-Language, else English", () => {
  expect(languageFromAccept("es-MX,es;q=0.9,en;q=0.8")).toBe("es");
  expect(languageFromAccept("en-US,en;q=0.9,es;q=0.8")).toBe("en");
  expect(languageFromAccept("fr-FR, es;q=0.5, en;q=0.4")).toBe("es");
  expect(languageFromAccept("en;q=0.2, ES-us;q=0.7")).toBe("es");
  expect(languageFromAccept("es;q=0, en;q=0.1")).toBe("en");
  expect(languageFromAccept("fr, de")).toBeNull();
  expect(languageFromAccept("")).toBeNull();
  expect(languageFromAccept(null)).toBeNull();
  expect(languageFromAccept("esperanto")).toBeNull();
  expect(languageOrNull("es")).toBe("es");
  expect(languageOrNull("ES")).toBeNull();
  expect(pageLanguage({ query: "en", cookie: "es", stored: "es", accept: "es" })).toBe("en");
  expect(pageLanguage({ query: "fr", cookie: "es", accept: "en" })).toBe("es");
  expect(pageLanguage({ cookie: "nope", stored: "es", accept: "en" })).toBe("es");
  expect(pageLanguage({ accept: "es-MX" })).toBe("es");
  expect(pageLanguage({})).toBe("en");
});

test("the copy never reads as a firm price, a promised callback or coverage, and the disclaimer says so", () => {
  for (const lang of ["en", "es"] as const) {
    const c = COPY[lang];
    const all = [JSON.stringify(c), ...[true, false].flatMap((d) => [c.lede(d), c.disclaimer(d), c.contactSub(d), c.doneP(d), c.estLabel(d, "x"), c.footer(d)])].join(" ");
    expect(all).not.toMatch(/real price|precio real|calls you back|le llama|ballpark|estimado aproximado|maleza|a plazo|M[aá]ndeme/i);
    for (const demo of [true, false]) {
      expect(c.disclaimer(demo)).toContain(lang === "es" ? "Enviar esta solicitud no le da cobertura." : "Sending this request does not give you coverage.");
      expect(c.doneP(demo)).toContain(lang === "es" ? "El precio final puede cambiar." : "Final prices can differ.");
    }
    expect(c.contactSub(false)).toContain(lang === "es" ? "El precio final puede cambiar." : "Final prices can differ.");
    expect(c.errors.sendFailed("Sample Agency")).toContain("Sample Agency");
    expect(c.errors.sendFailed("Sample Agency", "(555) 010-0100")).not.toMatch(/[—–]/);
    expect(all).not.toContain("...");
  }
  expect(COPY.es.errors.fix).toBe("Revise las respuestas marcadas arriba.");
  expect(COPY.en.errors.fix).toBe("Check the answers marked above.");
  // The agency's phone in the next step, and its name alone when it has no phone.
  expect(COPY.en.errors.sendFailed("Sample Agency", "(555) 010-0100")).toBe(
    "Your request was not sent. Check your connection and try again. If it keeps happening, call Sample Agency at (555) 010-0100.");
  expect(COPY.es.errors.sendFailed("Sample Agency", "(555) 010-0100")).toBe(
    "Su solicitud no se envió. Revise su conexión e intente de nuevo. Si sigue pasando, llame a Sample Agency al (555) 010-0100.");
  expect(COPY.en.errors.sendFailed("Sample Agency", null)).toBe(
    "Your request was not sent. Check your connection and try again. If it keeps happening, call Sample Agency.");
  expect(COPY.es.errors.sendFailed("Sample Agency")).toBe(
    "Su solicitud no se envió. Revise su conexión e intente de nuevo. Si sigue pasando, llame a Sample Agency.");
});

/** WCAG relative luminance of #rrggbb. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

test("--control borders are at least 3:1 against the page and panel backgrounds, light and dark", () => {
  const css = readFileSync(join(process.cwd(), "apps/web/src/app/globals.css"), "utf8");
  const dark = css.slice(css.indexOf("prefers-color-scheme: dark"));
  const light = css.slice(0, css.indexOf("prefers-color-scheme: dark"));
  const token = (block: string, name: string) => {
    const m = block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
    expect(m, `${name} token`).not.toBeNull();
    return m![1]!;
  };
  for (const block of [light, dark]) {
    for (const bg of ["surface", "bg"]) {
      expect(contrast(token(block, "control"), token(block, bg)), `control on ${bg}`).toBeGreaterThanOrEqual(3);
    }
    // --rule stays a light divider; it is not good enough for a control, which is why --control exists.
    expect(contrast(token(block, "rule"), token(block, "surface"))).toBeLessThan(3);
  }
  // The calculator and the upload pages use it for their controls.
  for (const f of ["components/quote/QuoteCalculator.tsx", "components/upload/UploadPage.tsx", "components/upload/NewClientForm.tsx"]) {
    expect(readFileSync(join(process.cwd(), "apps/web/src", f), "utf8"), f).toContain("border-control");
  }
});
