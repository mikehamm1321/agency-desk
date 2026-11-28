import { expect, test } from "@playwright/test";

test("home page renders and sends the security headers", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Agency Desk" })).toBeVisible();
  expect(res?.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res?.headers()["x-powered-by"]).toBeUndefined();
});
