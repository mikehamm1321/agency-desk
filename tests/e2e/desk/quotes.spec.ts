// AD-033: the Quote requests desk on the work list, and one home brief for all five desks. A quote request's contents
// went to the office mailbox: the desk reads the work list only, never a request's details, and stores nothing else.
import { expect, test, type Page } from "@playwright/test";
import { WorkItem } from "../../../packages/core/src/contracts/work.ts";
import { createMockBackend, demoNow, demoWork, MOCK_STATE_KEY } from "../../../apps/web/src/lib/desk-store/index.mjs";
import { WorkPatch } from "./contract.ts";

/** Serves /api/desk/** from the mock backend in the test process; records each change and which page asked. */
async function mockApi(page: Page) {
  const mock = createMockBackend({ now: demoNow });
  const patches: unknown[] = [];
  const asked: { page: string; path: string }[] = [];
  await page.route("**/api/desk/**", async (route) => {
    const req = route.request();
    asked.push({ page: new URL(req.frame().url()).pathname, path: new URL(req.url()).pathname });
    if (req.method() === "PATCH") patches.push(JSON.parse(req.postData() || "null"));
    const res = await mock.fetch(req.url(), { method: req.method(), body: req.postData() ?? undefined });
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  });
  return { mock, patches, asked };
}

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function openShell(page: Page, query = "?backend=http") {
  await page.goto(`/desk/shell.html${query}`);
  await expect(page.locator("#brief-lead")).not.toHaveText(/Checking/);
}
const quotes = (page: Page) => page.frameLocator("#f-quotes");
async function openQuotes(page: Page) {
  await page.evaluate(() => (window as unknown as { home(): void }).home());
  await page.locator('[data-open="quotes"]').click();
  await expect(page.locator("#f-quotes")).toBeVisible();
}
const row = (page: Page, name: string) => quotes(page).locator(".qrow", { hasText: name });
const itemOf = (items: { label: string; status: string; assignee: string | null }[], name: string) => items.find((x) => x.label === name)!;

function slackOf(text: string) {
  const late = /(\d+) days? late/.exec(text), left = /(\d+) days left/.exec(text);
  return late ? -Number(late[1]) : /Due today/.test(text) ? 0 : /Due tomorrow/.test(text) ? 1 : left ? Number(left[1]) : NaN;
}

/** localStorage and sessionStorage as the home page and each desk see them. */
async function storage(page: Page) {
  const frames = [page.mainFrame(), ...page.frames().filter((f) => /\/desk\/(renewals|service|bills|quotes)\.html/.test(f.url()))];
  return Promise.all(frames.map((f) => f.evaluate(() => ({
    url: location.pathname,
    local: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])),
    session: Object.fromEntries(Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k)])),
  }))));
}

test("the quotes desk lists today's requests, not delivered first, from the work list alone", async ({ page }) => {
  const errors = watchErrors(page);
  const { asked } = await mockApi(page);
  await openShell(page);
  await openQuotes(page);
  const today = quotes(page).locator(".qrow.s-new");
  await expect(today).toHaveCount(5);
  // Not delivered first of all, then newest first.
  await expect(today.first()).toContainText("Grace Kimura");
  await expect(today.first()).toContainText("Not delivered: call back");
  const names = await today.locator(".who").allTextContents();
  expect(names).toEqual(["Grace Kimura", "Ramírez Framing", "Sample Delivery Co", "Lucía Ortega", "Dan Whitaker"]);
  await expect(row(page, "Lucía Ortega")).toContainText("Spanish");
  // Each request shows its insurance line, the work item's topic (AD-034).
  for (const [name, topic] of [["Dan Whitaker", "Auto"], ["Lucía Ortega", "Home"], ["Grace Kimura", "Renters"], ["Ramírez Framing", "Workers comp"], ["Sample Delivery Co", "Commercial auto"]]) {
    await expect(row(page, name!).locator(".tag.topic")).toHaveText(topic!);
  }
  await expect(row(page, "Lucía Ortega")).toContainText("Details are in the email the agency received.");
  await expect(row(page, "Lucía Ortega")).toContainText("@intake.sample-agency.example>");
  await expect(row(page, "Dan Whitaker")).toContainText(/Received \d+ (min|hours?) ago|Received just now/);
  // The desk asked for its work list and nothing else: no request details were fetched.
  const mine = asked.filter((a) => a.page === "/desk/quotes.html");
  expect(mine.length).toBeGreaterThan(0);
  expect(mine.every((a) => a.path === "/api/desk/work")).toBe(true);
  expect(errors).toEqual([]);
});

test("called back, quoted, closed and assign go through updateWork and are still there after a reload", async ({ page }) => {
  const errors = watchErrors(page);
  const { mock, patches } = await mockApi(page);
  await openShell(page);
  await openQuotes(page);
  await row(page, "Dan Whitaker").locator("[data-callback]").click();
  await quotes(page).locator("#cb-step").fill("Sending him the auto questions by text");
  await quotes(page).locator("[data-cbsave]").click();
  await expect.poll(() => itemOf(mock.state().items, "Dan Whitaker").status).toBe("waiting_on_client");
  await row(page, "Lucía Ortega").locator("[data-quoted]").click();
  await expect.poll(() => itemOf(mock.state().items, "Lucía Ortega").status).toBe("ready");
  await row(page, "Grace Kimura").locator("[data-assign]").click();
  await expect.poll(() => itemOf(mock.state().items, "Grace Kimura").assignee).toBe("Owner");
  await row(page, "Ramírez Framing").locator("[data-close]").click();
  await expect.poll(() => itemOf(mock.state().items, "Ramírez Framing").status).toBe("closed");

  expect(patches).toHaveLength(4);
  for (const p of patches) WorkPatch.parse(p);
  expect(patches[0]).toEqual({ status: "waiting_on_client", nextStep: "Sending him the auto questions by text", dueOn: "2026-10-23" });
  expect(patches[1]).toMatchObject({ status: "ready" });
  expect(patches[2]).toEqual({ assignee: "Owner" });
  expect(patches[3]).toEqual({ status: "closed" });
  for (const item of mock.state().items) WorkItem.parse(item);

  await page.reload();
  await expect(page.locator("#brief-lead")).not.toHaveText(/Checking/);
  await openQuotes(page);
  await expect(quotes(page).locator(".qrow.s-called_back")).toContainText("Sending him the auto questions by text. Follow up by Fri, Oct 23");
  await expect(quotes(page).locator(".qrow.s-quoted")).toContainText("Lucía Ortega");
  await expect(row(page, "Grace Kimura")).toContainText("Assigned to Owner");
  await expect(quotes(page).locator(".qrow.s-new")).toHaveCount(2);

  // The browser holds no request contents: nothing in localStorage, and only the "Signed in as" choice in sessionStorage.
  const seen = await storage(page);
  expect(seen.map((s) => s.url)).toContain("/desk/quotes.html");
  for (const s of seen) {
    expect(s.local, `${s.url} localStorage`).toEqual({});
    for (const key of Object.keys(s.session)) expect(key, s.url).toMatch(/^agency-desk:ui:(renewals|service|bills|quotes)$/);
    if (s.session["agency-desk:ui:quotes"]) expect(JSON.parse(s.session["agency-desk:ui:quotes"])).toEqual({ role: "owner" });
  }
  expect(errors).toEqual([]);
});

test("the home brief lists quote requests with the other desks, most overdue first, each once", async ({ page }) => {
  const errors = watchErrors(page);
  await mockApi(page);
  // What each desk posts to the home page.
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const w = window as unknown as { posted: { desk: string; items: { who: string; what: string }[] }[] };
    w.posted = [];
    addEventListener("message", (e) => { if (e.data && e.data.type === "desk-summary") w.posted.push(e.data); });
  });
  await openShell(page);
  await expect(page.locator("#n-quotes")).toHaveText("5 open, 1 late");
  // Here the tax desk shows its notice (no AGENCY_DEMO on this server) and posts nothing: its tile stays a link and the
  // brief does not wait for it. tests/e2e/tax/home.spec.ts runs it where the sample season runs.
  await expect(page.locator("#n-tax")).toHaveText("Opens its own list");
  await expect(page.locator("#brief-lead")).toContainText("renewals, service, bills and quote requests");
  await page.locator("#brief-more").click();
  const items = page.locator(".bitem");
  const slacks = (await items.locator(".slack").allTextContents()).map(slackOf);
  expect(slacks.every(Number.isFinite)).toBe(true);
  expect(slacks).toEqual([...slacks].sort((a, b) => a - b));
  const grace = items.filter({ hasText: "Grace Kimura" });
  await expect(grace).toHaveCount(1);
  await expect(grace).toContainText("Quote request not delivered: call back");
  await expect(grace).toContainText("Quote requests");
  await expect(grace).toContainText("1 day late");
  // Website requests are on the Quote requests desk only (AD-034): listed once, from there.
  await expect(items.filter({ hasText: "Sample Delivery Co" })).toHaveCount(1);
  await expect(items.filter({ hasText: "Sample Delivery Co" })).toContainText("Quote requests");
  await expect(items.filter({ hasText: "Ramírez Framing" })).toContainText("Quote requests");
  const posted = await page.evaluate(() => (window as unknown as { posted: { desk: string; items: { who: string; what: string }[] }[] }).posted);
  const renewals = posted.filter((p) => p.desk === "renewals");
  expect(renewals.length).toBeGreaterThan(0);
  for (const p of renewals) {
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.items.filter((x) => /^Website request/.test(x.what) || ["Sample Delivery Co", "Ramírez Framing"].includes(x.who))).toEqual([]);
  }
  await expect(page.frameLocator("#f-renewals").locator("#app")).not.toContainText("Sample Delivery Co");
  await expect(page.frameLocator("#f-renewals").locator("[data-leadclose], [data-leadreply], .k-lead")).toHaveCount(0);
  const desks = new Set((await items.locator(".tag").allTextContents()));
  for (const d of ["Renewals", "Service desk", "Bills to pay", "Quote requests"]) expect(desks).toContain(d);

  // A brief item opens the quotes desk at that request.
  await grace.click();
  await expect(page.locator("#f-quotes")).toBeVisible();
  await expect(quotes(page).locator(".qrow.focus")).toContainText("Grace Kimura");
  expect(errors).toEqual([]);
});

test("the tax documents tile opens the tax desk in the frame, with a way back home", async ({ page }) => {
  await mockApi(page);
  await openShell(page);
  await page.locator('[data-open="tax"]').click();
  const f = page.locator("#f-tax");
  await expect(f).toBeVisible();
  await expect(f).toHaveAttribute("src", "/desk/tax");
  // The desk itself, or its plain notice where the sample may not run (the shared e2e server is a production build).
  await expect(page.frameLocator("#f-tax").locator("main")).toBeVisible();
  await expect(page.locator("#frame-bar")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#tax");
  await page.locator("#frame-home").click();
  await expect(f).toBeHidden();
  await expect(page.locator("#frame-bar")).toBeHidden();
  await expect(page.locator("#brief")).toBeVisible();
});

test("the demo runs on the in-page mock: a quote request called back is still called back after a reload", async ({ page }) => {
  const errors = watchErrors(page);
  let api = 0;
  await page.route("**/api/desk/**", (route) => { api++; return route.abort(); });
  await openShell(page, "");
  await openQuotes(page);
  await row(page, "Dan Whitaker").locator("[data-callback]").click();
  await quotes(page).locator("[data-cbsave]").click();
  await expect(quotes(page).locator(".qrow.s-called_back")).toContainText("Dan Whitaker");
  await page.reload();
  await expect(page.locator("#brief-lead")).not.toHaveText(/Checking/);
  await openQuotes(page);
  await expect(quotes(page).locator(".qrow.s-called_back")).toContainText("Called back. Waiting on the client. Follow up by Fri, Oct 23");
  expect(api).toBe(0);
  // The mock server's state is the work list, and it holds the same fields the seed has: nothing about the request.
  const labels = new Set(demoWork().filter((x) => x.type === "quote_request").map((x) => x.label));
  for (const s of await storage(page)) {
    expect(s.local, `${s.url} localStorage`).toEqual({});
    const { items } = JSON.parse(s.session[MOCK_STATE_KEY]!);
    for (const item of items) WorkItem.parse(item);
    expect(items.filter((x: { type: string }) => x.type === "quote_request").map((x: { label: string }) => x.label).sort()).toEqual([...labels].sort());
  }
  expect(errors).toEqual([]);
});
