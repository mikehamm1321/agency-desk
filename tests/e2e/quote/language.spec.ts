// The calculator's language: ?lang=, then the language cookie, then Accept-Language, and <html lang> matching what
// is shown from the first paint (screen readers and translation prompts read it before the page is interactive).
import { expect, test } from "@playwright/test";
import { LANG_COOKIE } from "../../../apps/web/src/lib/quote/copy.ts";
import { recordLangAtFirstPaint } from "./helpers.ts";

const H1 = { en: "Get a rough price in a minute.", es: "Un precio aproximado en un minuto." };

test("?lang=es: Spanish, and <html lang> is es on first paint", async ({ page }) => {
  const firstLang = await recordLangAtFirstPaint(page);
  await page.goto("/q/demo?lang=es");
  expect(await firstLang()).toBe("es");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1.es);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
});

test.describe("a Spanish browser (Accept-Language: es-MX) with a plain link", () => {
  test.use({ locale: "es-MX", extraHTTPHeaders: { "accept-language": "es-MX,es;q=0.9" } });

  test("opens in Spanish, with <html lang> es on first paint", async ({ page }) => {
    const firstLang = await recordLangAtFirstPaint(page);
    await page.goto("/q/demo");
    expect(await firstLang()).toBe("es");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1.es);
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page).toHaveTitle(/Calculadora de precio de seguro/);
  });

  test("?lang=en still wins, and the server HTML is already English", async ({ page, request }) => {
    const firstLang = await recordLangAtFirstPaint(page);
    await page.goto("/q/demo?lang=en");
    expect(await firstLang()).toBe("en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1.en);
    const html = await (await request.get("/q/demo", { headers: { "accept-language": "es-MX,es;q=0.9" } })).text();
    expect(html).toContain(H1.es);
    expect(html).toContain('document.documentElement.lang="es"');
  });
});

test("an English browser with a plain link gets English", async ({ page }) => {
  const firstLang = await recordLangAtFirstPaint(page);
  await page.goto("/q/demo");
  expect(await firstLang()).toBe("en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1.en);
});

test("the language is remembered in a cookie, and the cookie comes before Accept-Language", async ({ page, context }) => {
  await page.goto("/q/demo");
  await page.getByRole("button", { name: "Español", exact: true }).click();
  await expect.poll(async () => (await context.cookies()).find((c) => c.name === LANG_COOKIE)?.value).toBe("es");
  const firstLang = await recordLangAtFirstPaint(page);
  await page.goto("/q/demo");
  expect(await firstLang()).toBe("es");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1.es);
  // ?lang= beats the cookie.
  await page.goto("/q/demo?lang=en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1.en);
});
