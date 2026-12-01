import { expect, test } from "@playwright/test";

test("home page renders and sends the security headers", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Agency Desk" })).toBeVisible();
  expect(res?.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res?.headers()["x-powered-by"]).toBeUndefined();
});

// Titles use --heading, never --ink (the brand navy stays dark in dark mode). Checked in both themes.
for (const scheme of ["light", "dark"] as const) {
  test(`home title is readable in ${scheme} mode (contrast at least 4.5:1)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    const ratio = await page.getByRole("heading", { name: "Agency Desk" }).evaluate((el) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r ?? 0) + 0.7152 * f(g ?? 0) + 0.0722 * f(b ?? 0);
      };
      const a = lum(rgb(getComputedStyle(el).color));
      const b = lum(rgb(getComputedStyle(document.body).backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
}
