import { expect, test } from "@playwright/test";
import { contentHeight, frameHeights, hostPage } from "./embed-host.ts";

// The test server is on localhost, and Chromium refuses a public https page reaching a loopback address (Local
// Network Access). A real agency site reaches the app's public host, so the check is turned off for this file only.
test.use({ launchOptions: { args: ["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"] } });

test("an agency's own https site can frame the calculator", async ({ page, baseURL }) => {
  await page.route("https://agency-site.example/", (r) => r.fulfill({ contentType: "text/html", body: hostPage(`${baseURL}/embed/quote.js`, 'data-office="demo"') }));
  await page.goto("https://agency-site.example/");
  const calc = page.frameLocator("iframe[data-agency-desk-quote]");
  await expect(calc.getByRole("heading", { level: 1 })).toHaveText("Get a ballpark price in a minute.");
  await calc.locator('[data-line="renters"]').click();
  await calc.getByRole("button", { name: "See my estimate" }).click();
  await expect(calc.getByTestId("range")).toBeVisible();
  await expect.poll(async () => (await frameHeights(page)) - (await contentHeight(page)), { timeout: 10_000 }).toBe(0);
});
