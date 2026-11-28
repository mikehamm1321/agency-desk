// AD-034: the tax desk inside the Office Desk home, on its own AGENCY_DEMO=1 server (servers.ts) so the sample season
// runs. Framed, it posts a status-only desk-summary; the home's tile shows its counts and the brief merges its lines.
// No form value, issuer or tax ID is ever in the message, for any role. Opened on its own, it posts nothing.
import { randomBytes } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { demoTest as test, expect } from "./servers.ts";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the desk is for laptops and tablets"));

interface Posted { type: string; desk: string; items: Record<string, unknown>[] }

async function as(context: BrowserContext, role: string, base: string) {
  const url = new URL(base);
  const session = randomBytes(12).toString("hex");
  await context.addCookies(["desk_role", "desk_mock", "desk_lang"].map((name, i) => ({
    name, value: [role, session, "en"][i] as string, domain: url.hostname, path: "/desk/tax", httpOnly: true, sameSite: "Strict" as const,
  })));
}

/** Records every desk-summary the home page receives, and any page error. */
async function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const w = window as unknown as { posted: unknown[] };
    w.posted = [];
    addEventListener("message", (e) => { if (e.data && e.data.type === "desk-summary") w.posted.push(e.data); });
  });
  return errors;
}
const posted = (page: Page) => page.evaluate(() => (window as unknown as { posted: Posted[] }).posted);
const taxItems = async (page: Page) => {
  await expect.poll(async () => (await posted(page)).some((p) => p.desk === "tax")).toBe(true);
  return (await posted(page)).filter((p) => p.desk === "tax").at(-1)!.items;
};

// Values on the sample documents (made-up people and payers): none may reach the home page.
const VALUES = ["949186324", "949-18-6324", "071396663", "07-1396663", "6324", "6663",
  "Harborlight Logistics LLC", "Pacific Coast Credit Union", "Ashgrove Home Health", "Granite Arch", "Juniper Hollow", "Orvella"];

test("framed in the home, the tax desk posts status-only lines; the tile shows counts and the brief merges them", async ({ page, context, baseURL }) => {
  await as(context, "preparer", baseURL!);
  const errors = await watch(page);
  await page.goto("/desk/shell.html");
  const items = await taxItems(page);
  expect(items.length).toBeGreaterThan(5);
  for (const x of items) {
    expect(Object.keys(x).sort()).toEqual(["slack", "tone", "what", "when", "who"]);
    expect(Number.isFinite(x.slack)).toBe(true);
    expect(String(x.what)).toMatch(/^(Documents to check|Missing: .+|Upload link not opened)$/);
  }
  const dump = JSON.stringify(items);
  for (const v of VALUES) expect(dump, v).not.toContain(v);

  // The tile has counts instead of the link text, and the brief lists the tax lines with the other desks'.
  await expect(page.locator("#n-tax")).toHaveText(new RegExp(`^${items.length} open`));
  await expect(page.locator("#brief-lead")).toContainText("quote requests and tax documents");
  await page.locator("#brief-more").click();
  const tax = page.locator(".bitem", { hasText: "Tax documents" });
  await expect(tax).toHaveCount(items.length);
  await expect(tax.filter({ hasText: "Hernández Peña, Begoña" }).filter({ hasText: "Documents to check" })).toHaveCount(1);
  await expect(tax.filter({ hasText: "Ramírez, María" })).toContainText("Missing: 1099-R, SSA-1099");
  for (const v of VALUES) await expect(page.locator("#brief")).not.toContainText(v);
  const slacks = await page.locator(".bitem .slack").allTextContents();
  expect(slacks.length).toBeGreaterThan(items.length);

  // A tax line opens the tax desk in the frame.
  await tax.first().click();
  await expect(page.locator("#f-tax")).toBeVisible();
  await expect(page.frameLocator("#f-tax").getByTestId("today")).toBeVisible();
  expect(errors).toEqual([]);
});

test("front desk gets the same status-only lines as the preparer", async ({ browser, baseURL }) => {
  const lines: Record<string, unknown>[][] = [];
  for (const role of ["preparer", "front_desk"]) {
    const context = await browser.newContext();
    await as(context, role, baseURL!);
    const page = await context.newPage();
    await watch(page);
    await page.goto("/desk/shell.html");
    lines.push(await taxItems(page));
    await context.close();
  }
  // Each role works on its own fresh sample season, so the two lists agree; the "came in" times may cross a minute.
  const strip = (xs: Record<string, unknown>[]) => xs.map(({ who, what, slack, tone }) => ({ who, what, slack, tone }));
  expect(strip(lines[1]!)).toEqual(strip(lines[0]!));
});

test("opened on its own, the tax desk posts nothing", async ({ page, context, baseURL }) => {
  await as(context, "preparer", baseURL!);
  await page.addInitScript(() => {
    const w = window as unknown as { sent: unknown[] };
    w.sent = [];
    const post = window.postMessage.bind(window);
    window.postMessage = ((m: unknown, o?: unknown) => { w.sent.push(m); return post(m, o as string); }) as typeof window.postMessage;
  });
  await page.goto("/desk/tax");
  await expect(page.getByTestId("today")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { sent: { type?: string }[] }).sent.filter((m) => m && m.type === "desk-summary"))).toEqual([]);
});
