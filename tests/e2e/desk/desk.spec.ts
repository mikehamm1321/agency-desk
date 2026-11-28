// AD-022: the legacy desks on the work list. Each page reads the work list and the records' details through the desk
// store; only work-list fields go back, through updateWork; record details are never stored in the browser.
import { expect, test, type Page } from "@playwright/test";
import { WorkItem } from "../../../packages/core/src/contracts/work.ts";
import { createMockBackend, demoDetails, demoNow, demoWork, MOCK_STATE_KEY } from "../../../apps/web/src/lib/desk-store/index.mjs";
import { WorkPatch } from "./contract.ts";

/** Serves /api/desk/** from the mock backend in the test process and records every change sent. */
async function mockApi(page: Page) {
  const mock = createMockBackend({ now: demoNow });
  const patches: unknown[] = [];
  await page.route("**/api/desk/**", async (route) => {
    const req = route.request();
    if (req.method() === "PATCH") patches.push(JSON.parse(req.postData() || "null"));
    const res = await mock.fetch(req.url(), { method: req.method(), body: req.postData() ?? undefined });
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  });
  return { mock, patches };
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

const desk = (page: Page, name: string) => page.frameLocator(`#f-${name}`);
async function openDesk(page: Page, name: string, tab?: string) {
  // Back to the home page first (after a reload the shell reopens the desk named in the address).
  await page.evaluate(() => (window as unknown as { home(): void }).home());
  await page.locator(`[data-open="${name}"]`).click();
  await expect(page.locator(`#f-${name}`)).toBeVisible();
  if (tab) await desk(page, name).locator(`.tab[data-view="${tab}"]`).click();
}
const workFor = (items: { refs: { externalId: string }[]; status: string }[], externalId: string) => items.find((x) => x.refs[0]!.externalId === externalId)!;

/** Every string a record's details hold that the work list does not: none of these may be in browser storage. */
function detailStrings() {
  const onList = new Set<string>();
  const keep = (v: unknown): void => { if (typeof v === "string") onList.add(v); else if (v && typeof v === "object") Object.values(v).forEach(keep); };
  for (const item of demoWork()) { keep(item.label); keep(item.status); for (const c of item.checklist) keep([c.expected, c.from, c.status]); }
  const out = new Set<string>();
  const walk = (v: unknown) => {
    // Dates are on the work list too (due dates, checklist dates), so a bare date is not a detail.
    if (typeof v === "string") { if (v.length >= 8 && !onList.has(v) && !/^\d{4}-\d{2}-\d{2}$/.test(v)) out.add(v); }
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  for (const d of demoDetails().values()) walk(d);
  return [...out];
}

/** localStorage and sessionStorage as seen by the home page and each desk. */
async function storage(page: Page) {
  const frames = [page.mainFrame(), ...page.frames().filter((f) => /\/desk\/(renewals|service|bills|quotes)\.html/.test(f.url()))];
  return Promise.all(frames.map((f) => f.evaluate(() => ({
    url: location.pathname,
    local: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])),
    session: Object.fromEntries(Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k)])),
  }))));
}

function slackOf(text: string) {
  const late = /(\d+) days? late/.exec(text), left = /(\d+) days left/.exec(text);
  return late ? -Number(late[1]) : /Due today/.test(text) ? 0 : /Due tomorrow/.test(text) ? 1 : left ? Number(left[1]) : NaN;
}

test("each desk loads from the work list and the home brief lists items most overdue first", async ({ page }) => {
  const errors = watchErrors(page);
  const { mock } = await mockApi(page);
  await openShell(page);
  for (const n of ["renewals", "service", "bills", "quotes"]) await expect(page.locator(`#n-${n}`)).toHaveText(/open|all clear/);
  // AD-022's 22 and 6, with the quotes desk (AD-033): its five new requests replace the renewals desk's two website
  // requests (website requests are on the quotes desk only, AD-034), and one of the five came in yesterday: 25 today,
  // 7 late.
  await expect(page.locator("#brief-lead")).toHaveText(/25 things need someone today, and 7 are already late/);
  await page.locator("#brief-more").click();
  const slacks = (await page.locator(".bitem .slack").allTextContents()).map(slackOf);
  expect(slacks.length).toBeGreaterThan(8);
  expect(slacks.every(Number.isFinite)).toBe(true);
  expect(slacks).toEqual([...slacks].sort((a, b) => a - b));
  await expect(page.locator(".bitem").first()).toContainText("Salsipuedes Tree Service");
  // The work list is read once per type, and every reference on it is read live, except a quote request's: its
  // contents went to the office mailbox, and only the quotes desk lists it (AD-033, AD-034).
  const reads = mock.calls.filter((c) => c.method === "GET");
  expect(reads.filter((c) => c.path === "/api/desk/work").map((c) => c.query.type).sort()).toEqual(["agency_bill", "quote_request", "renewal", "service"]);
  const detailRead = (item: { refs: { externalId: string }[] }) => reads.some((c) => c.path === "/api/desk/details" && item.refs.some((r) => r.externalId === c.query.id));
  for (const item of mock.state().items) { WorkItem.parse(item); expect(detailRead(item), item.label).toBe(item.type !== "quote_request"); }
  for (const name of ["renewals", "service", "bills", "quotes"]) await expect(desk(page, name).locator("#app")).not.toBeEmpty();
  expect(errors).toEqual([]);
});

test("marking an item done goes through updateWork and is still done after a reload", async ({ page }) => {
  const errors = watchErrors(page);
  const { mock, patches } = await mockApi(page);
  await openShell(page);
  await page.locator("#brief-more").click();
  await expect(page.locator("#brief")).toContainText("Change the garaging address");
  await openDesk(page, "service", "changes");
  await desk(page, "service").locator('[data-eok="e3"]').click();
  await expect.poll(() => workFor(mock.state().items, "e3").status).toBe("done");
  expect(patches.length).toBeGreaterThan(0);
  for (const p of patches) WorkPatch.parse(p);
  expect(patches).toContainEqual(expect.objectContaining({ status: "done" }));

  await page.reload();
  await expect(page.locator("#brief-lead")).not.toHaveText(/Checking/);
  await page.evaluate(() => (window as unknown as { home(): void }).home());
  await page.locator("#brief-more").click();
  await expect(page.locator("#brief")).not.toContainText("Change the garaging address");
  await openDesk(page, "service", "changes");
  await expect(desk(page, "service").locator("#app")).toContainText("Done Oct 21. The endorsement matches what was asked.");
  expect(errors).toEqual([]);
});

test("opening an item reads its details live", async ({ page }) => {
  const { mock } = await mockApi(page);
  await openShell(page);
  await openDesk(page, "bills");
  const reads = () => mock.calls.filter((c) => c.path === "/api/desk/details").map((c) => c.query.id);
  const before = reads().length;
  await desk(page, "bills").locator('[data-select="s1"]').first().click();
  await expect.poll(() => reads().slice(before)).toContain("s1");

  await openDesk(page, "service", "certs");
  const mark = reads().length;
  await desk(page, "service").locator('[data-cert="k1"]').first().click();
  await expect.poll(() => reads().slice(mark)).toContain("k1");
});

test("after a full reload the browser holds no record details, only work-list changes went out", async ({ page }) => {
  const errors = watchErrors(page);
  const { mock, patches } = await mockApi(page);
  await openShell(page);
  // A change on each desk: close a website request (on the quotes desk), mark a change done, file a direct bill.
  await openDesk(page, "quotes");
  await desk(page, "quotes").locator(".qrow", { hasText: "Sample Delivery Co" }).locator("[data-close]").click();
  await openDesk(page, "service", "changes");
  await desk(page, "service").locator('[data-eok="e3"]').click();
  await openDesk(page, "bills");
  await desk(page, "bills").locator('[data-select="s4"]').first().click();
  await desk(page, "bills").locator('[data-file="s4"]').click();
  await expect.poll(() => ["lead-sample-2", "e3", "s4"].map((id) => workFor(mock.state().items, id).status)).toEqual(["closed", "done", "closed"]);
  for (const p of patches) WorkPatch.parse(p);

  await page.reload();
  await expect(page.locator("#brief-lead")).not.toHaveText(/Checking/);
  await page.evaluate(() => (window as unknown as { home(): void }).home());
  await page.locator("#brief-more").click();
  await expect(page.locator("#brief")).not.toContainText("Sample Delivery Co");
  await expect(page.locator("#brief")).not.toContainText("Direct bill from Coastal Commercial");
  for (const name of ["renewals", "service", "bills"]) await expect(desk(page, name).locator("#app")).not.toBeEmpty();

  const details = detailStrings();
  expect(details.length).toBeGreaterThan(100);
  const seen = await storage(page);
  expect(seen.length).toBe(5);
  for (const s of seen) {
    expect(s.local, `${s.url} localStorage`).toEqual({});
    for (const key of Object.keys(s.session)) expect(key, s.url).toMatch(/^agency-desk:ui:(renewals|service|bills|quotes)$/);
    const dump = JSON.stringify(s.session);
    expect(details.filter((d) => dump.includes(d)), `${s.url} sessionStorage`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test("the demo runs on the in-page mock: work-list changes survive a reload, details are never stored", async ({ page }) => {
  const errors = watchErrors(page);
  let api = 0;
  await page.route("**/api/desk/**", (route) => { api++; return route.abort(); });
  await openShell(page, "");
  await openDesk(page, "service", "changes");
  await desk(page, "service").locator('[data-eok="e3"]').click();
  await expect(desk(page, "service").locator("#app")).toContainText("Done Oct 21");
  await page.reload();
  await expect(page.locator("#brief-lead")).not.toHaveText(/Checking/);
  await openDesk(page, "service", "changes");
  await expect(desk(page, "service").locator("#app")).toContainText("Done Oct 21. The endorsement matches what was asked.");
  expect(api).toBe(0);

  const details = detailStrings();
  for (const s of await storage(page)) {
    expect(s.local, `${s.url} localStorage`).toEqual({});
    const server = s.session[MOCK_STATE_KEY];
    expect(server).toBeTruthy();
    const { items } = JSON.parse(server!);
    for (const item of items) WorkItem.parse(item);
    const dump = JSON.stringify(s.session);
    expect(details.filter((d) => dump.includes(d)), `${s.url} sessionStorage`).toEqual([]);
  }
  expect(errors).toEqual([]);
});
