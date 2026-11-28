// Shared bits for the calculator tests: the expected estimate comes from the rating engine itself.
import { expect, type Page } from "@playwright/test";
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
  await expect(range).toContainText(`${dollars(want.range.lowCents)} – ${dollars(want.range.highCents)}`);
  for (const c of want.carriers) {
    const row = page.locator(`[data-carrier="${c.carrier}"]`);
    await expect(row).toHaveAttribute("data-cents", String(c.cents));
    await expect(row).toContainText(dollars(c.cents));
  }
  await expect(page.locator("[data-carrier]")).toHaveCount(want.carriers.length);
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
