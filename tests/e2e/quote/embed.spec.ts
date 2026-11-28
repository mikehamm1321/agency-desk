import { expect, test } from "@playwright/test";
import { contentHeight, frameHeights, hostPage } from "./embed-host.ts";

test("the embed script on a plain page shows the calculator and resizes it", async ({ page, baseURL }) => {
  await page.route(`${baseURL}/__agency-site`, (r) => r.fulfill({ contentType: "text/html", body: hostPage("/embed/quote.js", 'data-office="demo" data-lang="es"') }));
  await page.goto(`${baseURL}/__agency-site`);

  const iframe = page.locator('iframe[data-agency-desk-quote="demo"]');
  await expect(iframe).toHaveAttribute("src", `${new URL(baseURL!).origin}/q/demo?embed=1&lang=es`);
  await expect(iframe).toHaveAttribute("title", "Calculadora de precio de seguro");
  // The frame sits where the script tag was.
  expect(await page.evaluate(() => document.querySelector("iframe")?.nextElementSibling?.id)).toBe("after");

  const calc = page.frameLocator('iframe[data-agency-desk-quote="demo"]');
  await expect(calc.getByRole("heading", { level: 1 })).toHaveText("Un precio aproximado en un minuto.");

  // The iframe takes the calculator's own height: no inner scroll bar, no gap.
  await expect.poll(async () => (await frameHeights(page)) - (await contentHeight(page)), { timeout: 10_000 }).toBe(0);
  const first = await frameHeights(page);

  await calc.locator('[data-line="auto"]').click();
  await calc.getByRole("button", { name: "Ver mi precio aproximado" }).click();
  await expect(calc.getByTestId("range")).toBeVisible();
  await expect.poll(async () => (await frameHeights(page)) - (await contentHeight(page)), { timeout: 10_000 }).toBe(0);
  expect(await frameHeights(page)).not.toBe(first);

  // A height message from anywhere but the calculator's own frame is ignored.
  const before = await frameHeights(page);
  await page.evaluate(() => window.postMessage({ type: "agency-desk:quote-height", height: 5000 }, "*"));
  await page.waitForTimeout(300);
  expect(await frameHeights(page)).toBe(before);
});

test("data-type starts the embedded calculator on a line; a bad office slug inserts nothing", async ({ page, baseURL }) => {
  await page.route(`${baseURL}/__agency-site`, (r) => r.fulfill({ contentType: "text/html", body: hostPage("/embed/quote.js", 'data-office="demo" data-type="event"') }));
  await page.goto(`${baseURL}/__agency-site`);
  const calc = page.frameLocator("iframe[data-agency-desk-quote]");
  await expect(calc.getByRole("heading", { level: 2, name: "Special event" })).toBeVisible();

  await page.route(`${baseURL}/__agency-site-2`, (r) => r.fulfill({ contentType: "text/html", body: hostPage("/embed/quote.js", 'data-office="../admin"') }));
  await page.goto(`${baseURL}/__agency-site-2`);
  await expect(page.locator("#after")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("frame-ancestors is relaxed for /q only", async ({ request }) => {
  const csp = async (path: string) => (await request.get(path)).headers()["content-security-policy"] ?? "";
  const ancestors = (policy: string) => policy.split(";").map((d) => d.trim()).find((d) => d.startsWith("frame-ancestors")) ?? "";
  expect(ancestors(await csp("/q/demo?embed=1")).split(/\s+/).sort()).toEqual(["'self'", "frame-ancestors", "https:"].sort());
  expect(ancestors(await csp("/q/demo"))).toContain("https:");
  expect(ancestors(await csp("/"))).toBe("frame-ancestors 'self'");
  const api = await request.post("/api/quote/estimate", { data: "{}" });
  expect(ancestors(api.headers()["content-security-policy"] ?? "")).toBe("frame-ancestors 'self'");
  // The rest of the policy still holds on /q.
  expect(await csp("/q/demo")).toContain("object-src 'none'");
});
