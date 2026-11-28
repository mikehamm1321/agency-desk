// Shared bits for the calculator tests: the expected estimate comes from the rating engine itself.
import { expect, type Locator, type Page } from "@playwright/test";
import type { QuoteAnswers, QuoteLine } from "../../../packages/core/src/contracts/quote.ts";
import { DEFAULT_RATE_SETTINGS, estimateQuote } from "../../../packages/core/src/quote/index.ts";
import { defaultRaw, toAnswers, type RawAnswers } from "../../../apps/web/src/lib/quote/answers.ts";

export const LINES: QuoteLine[] = ["auto", "home", "renters", "life", "gl", "wc", "cauto", "event"];

export function answersFor(line: QuoteLine, changes: RawAnswers = {}): QuoteAnswers {
  return toAnswers(line, { ...defaultRaw(line), ...changes }) as QuoteAnswers;
}

export const expected = (answers: QuoteAnswers) => estimateQuote(answers, DEFAULT_RATE_SETTINGS);

export const dollars = (cents: number) => `$${Math.floor(cents / 100).toLocaleString("en-US")}`;

/** Checks the carriers and the range on the page against estimateQuote for the same answers. */
export async function expectEstimateOnPage(page: Page, answers: QuoteAnswers) {
  const want = expected(answers);
  const range = page.getByTestId("range");
  await expect(range).toBeVisible();
  await expect(range).toHaveAttribute("data-low-cents", String(want.range.lowCents));
  await expect(range).toHaveAttribute("data-high-cents", String(want.range.highCents));
  await expectRangeText(range, want.range.lowCents, want.range.highCents);
  for (const c of want.carriers) {
    const row = page.locator(`[data-carrier="${c.carrier}"]`);
    await expect(row).toHaveAttribute("data-cents", String(c.cents));
    await expect(row).toContainText(dollars(c.cents));
  }
  await expect(page.locator("[data-carrier]")).toHaveCount(want.carriers.length);
}

/** Text as drawn (screen-reader-only words left out) and as read aloud (aria-hidden parts left out). */
export async function shownAndSpoken(el: Locator): Promise<{ shown: string; spoken: string }> {
  return el.evaluate((node) => {
    const text = (drop: string) => {
      const copy = node.cloneNode(true) as HTMLElement;
      copy.querySelectorAll(drop).forEach((n) => n.remove());
      return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
    };
    return { shown: text(".sr-only"), spoken: text('[aria-hidden="true"]') };
  });
}

/** The range shows "$100 – $200" and is read "$100 to $200" ("a" in Spanish), never "dash". */
export async function expectRangeText(range: Locator, lowCents: number, highCents: number) {
  const lang = await range.evaluate((n) => n.closest("[lang]")?.getAttribute("lang") ?? "en");
  const { shown, spoken } = await shownAndSpoken(range);
  expect(shown).toContain(`${dollars(lowCents)} – ${dollars(highCents)}`);
  expect(spoken).toContain(`${dollars(lowCents)} ${lang === "es" ? "a" : "to"} ${dollars(highCents)}`);
  expect(spoken).not.toContain("–");
}

/** Every visible input, select and textarea, described by its id, name, autocomplete and label text. */
export async function formFieldDescriptions(page: Page): Promise<string[]> {
  return page.locator("input, select, textarea").evaluateAll((els) =>
    els.map((el) => {
      const e = el as HTMLInputElement;
      const label = e.id ? document.querySelector(`label[for="${e.id}"]`)?.textContent ?? "" : "";
      const wrap = e.closest("label")?.textContent ?? "";
      return [e.id, e.name, e.getAttribute("autocomplete") ?? "", e.type, label, wrap].join(" | ");
    }),
  );
}

/** Words the calculator never uses for its own estimate (the disclaimer may say "not a quote or an offer"). */
export const FORBIDDEN_CLAIM = /\b(quotes?|quoted|offers?|bind|binds|bound|cotizaci[oó]n|cotizar|ofertas?)\b/i;

/**
 * Records <html lang> at the moment the page's first heading is parsed, which is before the browser can draw it and
 * long before React hydrates. A lang set only by an effect after hydration reads as the old value here.
 */
export async function recordLangAtFirstPaint(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __langAtFirstHeading?: string };
    const look = () => {
      if (w.__langAtFirstHeading === undefined && document.querySelector("h1")) {
        w.__langAtFirstHeading = document.documentElement.lang;
        mo.disconnect();
      }
    };
    const mo = new MutationObserver(look);
    mo.observe(document, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { __langAtFirstHeading?: string }).__langAtFirstHeading);
}
