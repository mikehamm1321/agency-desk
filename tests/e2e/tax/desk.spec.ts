// AD-042: the Tax documents desk in a browser, on the in-memory sample season (read in replay mode), on its own
// AGENCY_DEMO=1 server (servers.ts). Each test has
// its own sample session (a cookie), so nothing it changes is seen by another test. The desk is for laptops and
// tablets, not phones: these run in the desktop project, at laptop and tablet widths.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { demoTest as test, expect } from "./servers.ts";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the desk is for laptops and tablets"));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const W2 = id(201); // w2-001 photo: the two reads differ in box 2
const W2_TIN_DIGITS = "949186324"; // made-up employee SSN on the w2-001 sample
const W2_EIN_DIGITS = "071396663";
const A1095 = id(206); // the second read was refused: manual entry
const ID_DOC = id(207); // classification refused: manual entry, form not known
const LAPTOP = { width: 1366, height: 820 };
const TABLET = { width: 820, height: 1180 };

async function as(context: BrowserContext, role: string, base: string, lang = "en") {
  const url = new URL(base);
  const session = randomBytes(12).toString("hex");
  await context.addCookies(["desk_role", "desk_mock", "desk_lang"].map((name, i) => ({
    // The path the app's own sign-in uses, so a switch replaces these cookies instead of adding a second copy.
    name, value: [role, session, lang][i] as string, domain: url.hostname, path: "/desk/tax", httpOnly: true, sameSite: "Strict" as const,
  })));
}

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return errors;
}

const field = (page: Page, path: string) => page.locator(`[data-testid="field"][data-path="${path}"]`);

function noSideScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

test("preparer checks a W-2: the tick waits for the flag, corrections re-run the checks, the sheet has no full TIN, hand-off deletes it", async ({ page, context, baseURL }) => {
  await as(context, "preparer", baseURL!);
  await page.setViewportSize(LAPTOP);
  const errors = watch(page);
  await page.goto("/desk/tax");
  const rows = page.getByTestId("today-row");
  await expect(rows.first()).toHaveAttribute("data-id", W2);
  await expect(rows.first()).toContainText("Hernández Peña, Begoña");
  await expect(rows.first()).toContainText("Harborlight Logistics LLC");
  await rows.first().getByRole("link", { name: "Open" }).click();
  await expect(page).toHaveURL(new RegExp(`/desk/tax/doc/${W2}$`));

  // The photo is there, behind a short-lived private address; zoom and rotate work.
  const img = page.getByTestId("photo").locator("img");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(img).toHaveAttribute("data-zoom", "1.25");
  await page.getByRole("button", { name: "Rotate right" }).click();
  await expect(img).toHaveAttribute("data-turn", "90");

  // Box 2 is flagged first, with the reason; the tick waits.
  const flagged = page.getByTestId("flagged");
  await expect(flagged.locator('[data-testid="field"]').first()).toHaveAttribute("data-path", "box2");
  await expect(field(page, "box2")).toHaveAttribute("data-open", "true");
  await expect(field(page, "box2").getByTestId("reason")).toHaveText("The two reads differ");
  const tick = page.getByTestId("checked-tick");
  await expect(tick).toBeDisabled();

  // Tax IDs are masked; Show reveals one field.
  await expect(field(page, "employeeTin").getByTestId("masked")).toHaveText("***-**-6324");
  await expect(field(page, "employerEin").getByTestId("masked")).toHaveText("**-***6663");
  expect((await page.content()).replace(/[\s-]/g, "")).not.toContain(W2_TIN_DIGITS);
  await field(page, "employeeTin").getByTestId("show").click();
  await expect(field(page, "employeeTin").locator("input")).toHaveValue("949-18-6324");
  await expect(field(page, "employerEin").getByTestId("masked")).toBeVisible();
  await field(page, "employeeTin").getByTestId("hide").click();
  await expect(field(page, "employeeTin").getByTestId("masked")).toBeVisible();

  // A wrong social security tax raises the 6.2% check at once; putting it back clears it.
  const box4 = field(page, "box4");
  await box4.locator("input").fill("11,439.50");
  await box4.getByTestId("save").click();
  await expect(box4).toHaveAttribute("data-open", "true");
  await expect(box4.getByTestId("reason")).toHaveText("Social security tax is not 6.2% of wages");
  await expect(page.getByTestId("open-count")).toHaveAttribute("data-open", "2");
  await box4.locator("input").fill("11,439.00");
  await box4.getByTestId("save").click();
  await expect(box4).toHaveAttribute("data-open", "false");
  await expect(box4.getByTestId("reason")).toHaveCount(0);
  await expect(tick).toBeDisabled();

  // Confirm box 2: nothing left open, the tick works.
  await field(page, "box2").getByTestId("confirm").click();
  await expect(field(page, "box2")).toHaveAttribute("data-open", "false");
  await expect(page.getByTestId("open-count")).toHaveAttribute("data-open", "0");
  await expect(tick).toBeEnabled();
  await tick.check();
  await expect(tick).toBeChecked();
  await expect(page.getByTestId("check")).toContainText("Checked by Ana Preparer");

  // The hand-off: the sheet (PDF and CSV) with no full tax ID, and the archive name.
  const handoff = page.getByTestId("handoff");
  await expect(handoff).toContainText("deleted from Agency Desk");
  await expect(page.getByTestId("archive-name")).toHaveText("HernandezPena_Begona_W-2_HarborlightLogisticsLLC_2026.pdf");
  const pdf = await page.request.get(`/desk/tax/api/doc/${W2}/sheet?format=pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["cache-control"]).toContain("no-store");
  const bytes = await pdf.body();
  const text = execFileSync("pdftotext", ["-enc", "UTF-8", "-", "-"], { input: bytes }).toString("utf8").replace(/[\s-]/g, "");
  for (const digits of [W2_TIN_DIGITS, W2_EIN_DIGITS]) {
    expect(text).not.toContain(digits);
    expect(bytes.toString("latin1").replace(/[\s-]/g, "")).not.toContain(digits);
  }
  expect(text).toContain("6324");
  expect(text).toContain("11,439.00");
  const download = page.waitForEvent("download");
  await page.getByTestId("sheet-pdf").click();
  expect((await download).suggestedFilename()).toBe("HernandezPena_Begona_W-2_HarborlightLogisticsLLC_2026_sheet.pdf");
  const csv = await (await page.request.get(`/desk/tax/api/doc/${W2}/sheet?format=csv`)).text();
  expect(csv.replace(/[\s-]/g, "")).not.toContain(W2_TIN_DIGITS);
  expect(csv).toContain("***-**-6324");

  // Mark as entered: the document is gone, the checklist says where it went.
  const imageUrl = await img.getAttribute("src");
  await page.getByTestId("mark-entered").click();
  const done = page.getByTestId("done");
  await expect(done).toContainText("Entered in CrossLink");
  await expect(done.locator('[data-item]').first()).toHaveAttribute("data-status", "handed_off");
  await expect(done).toContainText(/W-2 · Harborlight Logistics LLC: In CrossLink, [A-Z][a-z]{2} \d{1,2}/);
  expect((await page.request.get(imageUrl!)).status()).toBe(404);
  expect((await page.request.get(`/desk/tax/api/doc/${W2}`)).status()).toBe(404);
  expect((await page.request.get(`/desk/tax/api/doc/${W2}/sheet?format=pdf`)).status()).toBe(404);
  await page.goto(`/desk/tax/doc/${W2}`);
  await expect(page.getByTestId("gone")).toBeVisible();
  await page.goto("/desk/tax?show=all");
  await expect(page.locator(`[data-testid="today-row"][data-id="${W2}"]`)).toHaveCount(0);
  expect(errors.filter((e) => !/404/.test(e))).toEqual([]);
});

test("front desk sees status, never values or images (pages and API)", async ({ page, context, browser, baseURL }) => {
  // A preparer in the same sample session makes an image address; the front desk cannot use it.
  const session = randomBytes(12).toString("hex");
  const url = new URL(baseURL!);
  const cookie = (name: string, value: string) => ({ name, value, domain: url.hostname, path: "/desk/tax", httpOnly: true, sameSite: "Strict" as const });
  const prep = await browser.newContext({ baseURL });
  await prep.addCookies([cookie("desk_role", "preparer"), cookie("desk_mock", session)]);
  const detail = await (await prep.request.get(`/desk/tax/api/doc/${W2}`)).json();
  expect(detail.image.url).toMatch(/^\/desk\/tax\/api\/image\/[0-9a-f]{48}$/);
  expect((await prep.request.get(detail.image.url)).status()).toBe(200);
  await prep.close();

  await context.addCookies([cookie("desk_role", "front_desk"), cookie("desk_mock", session)]);
  // Values, tax IDs, the photo's address. The issuer comes from the document too, so the list leaves it out; the
  // client's checklist (a work-list record) names who each document is from, so the document page may show it there.
  const leaks = ["6324", "6663", "9,027.19", "11,439.00", W2_TIN_DIGITS, "Begoña Hernández Peña", "/desk/tax/api/image/"];
  const list = await page.goto("/desk/tax");
  const listHtml = await list!.text();
  for (const l of [...leaks, "Harborlight"]) expect(listHtml.includes(l), l).toBe(false);
  await expect(page.locator(`[data-testid="today-row"][data-id="${W2}"]`)).toContainText("Waiting for a check");
  const doc = await page.goto(`/desk/tax/doc/${W2}`);
  const docHtml = await doc!.text();
  for (const l of leaks) expect(docHtml.includes(l), l).toBe(false);
  await expect(page.getByTestId("status-only")).toContainText("Only a preparer or the owner can open the values and the photo.");
  await expect(page.getByTestId("photo")).toHaveCount(0);
  await expect(page.getByTestId("field")).toHaveCount(0);

  const api = page.request;
  expect(await (await api.get(`/desk/tax/api/doc/${W2}`)).json()).toEqual({ error: "not_allowed" });
  expect((await api.get(detail.image.url)).status()).toBe(403);
  expect((await api.get(`/desk/tax/api/doc/${W2}/sheet?format=pdf`)).status()).toBe(403);
  const origin = { origin: baseURL!.replace(/\/$/, "") };
  for (const [path, body] of [["reveal", { path: "employeeTin" }], ["corrections", { changes: [{ path: "box2", confirm: true }] }], ["checked", {}], ["handoff", { route: "sheet" }]] as const) {
    const res = await api.post(`/desk/tax/api/doc/${W2}/${path}`, { data: body, headers: origin });
    expect(res.status(), path).toBe(403);
    expect(await res.text(), path).not.toContain("6324");
  }
});

test("writes from another site are refused", async ({ context, page, baseURL }) => {
  await as(context, "preparer", baseURL!);
  const res = await page.request.post(`/desk/tax/api/doc/${W2}/corrections`, { data: { changes: [{ path: "box2", confirm: true }] }, headers: { origin: "https://evil.example" } });
  expect(res.status()).toBe(403);
  const bad = await page.request.post(`/desk/tax/api/doc/${W2}/corrections`, { data: { changes: [{ path: "box2", value: 5 }] }, headers: { origin: baseURL!.replace(/\/$/, "") } });
  expect(await bad.json()).toEqual({ error: "bad_request" });
});

test("a refused document opens manual entry: the same field list, empty; an unknown form is chosen first", async ({ page, context, baseURL }) => {
  await as(context, "preparer", baseURL!);
  await page.setViewportSize(LAPTOP);
  await page.goto(`/desk/tax/doc/${A1095}`);
  await expect(page.getByTestId("check")).toContainText("Enter this document by hand");
  await expect(field(page, "recipientName").locator("input")).toHaveValue("");
  await expect(field(page, "recipientAddress").locator("textarea")).toHaveValue("");
  await expect(field(page, "policyNumber").locator("input")).toHaveValue("");
  await expect(field(page, "taxYear").getByTestId("reason")).toHaveText("Tax year missing");
  await expect(page.getByTestId("checked-tick")).toBeDisabled();
  await field(page, "taxYear").locator("input").fill("2026");
  await field(page, "taxYear").getByTestId("save").click();
  await expect(page.getByTestId("open-count")).toHaveAttribute("data-open", "0");
  await expect(page.getByTestId("checked-tick")).toBeEnabled();

  await page.goto(`/desk/tax/doc/${ID_DOC}`);
  await expect(page.getByTestId("pick-form")).toBeVisible();
  await page.getByLabel("Which form is it?").selectOption("ID");
  await page.getByRole("button", { name: "Use this form" }).click();
  await expect(field(page, "fullName").locator("input")).toHaveValue("");
  await field(page, "fullName").locator("input").fill("Hannah Pemberton");
  await field(page, "fullName").getByTestId("save").click();
  await expect(field(page, "fullName")).not.toHaveAttribute("data-open", "true");
  await page.getByTestId("checked-tick").check();
  await expect(page.getByTestId("handoff")).toBeVisible();
});

test("lists: newest first, filters, still missing and unused links, in English and Spanish", async ({ page, context, baseURL }) => {
  await as(context, "preparer", baseURL!);
  await page.setViewportSize(LAPTOP);
  await page.goto("/desk/tax");
  const ids = await page.getByTestId("today-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
  expect(ids).toEqual([201, 202, 203, 204, 205, 206, 207, 208, 209].map(id));
  await page.locator('select[name="form"]').selectOption("W-2");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/form=W-2/);
  await expect(page.getByTestId("today-row")).toHaveCount(3);
  const missing = page.locator(`[data-testid="missing-row"][data-client="${id(110)}"]`);
  await expect(missing).toContainText("1099-R");
  await expect(missing.getByTestId("link-unused")).toContainText("not opened yet");
  await expect(page.locator(`[data-testid="missing-row"][data-client="${id(101)}"]`)).toContainText("1099-INT · Pacific Coast Credit Union (last season)");

  await page.getByRole("button", { name: "Español" }).click();
  await expect(page.getByRole("heading", { name: "Esperando revisión" })).toBeVisible();
  await expect(page).toHaveURL(/form=W-2/);
  await page.goto(`/desk/tax/doc/${W2}`);
  await expect(field(page, "box2").getByTestId("reason")).toHaveText("Las dos lecturas no coinciden");
  expect(await page.content()).not.toContain("—");
});

test("the role switch is a form on the page; the default is front desk", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "desk_mock", value: randomBytes(12).toString("hex"), domain: new URL(baseURL!).hostname, path: "/" }]);
  await page.goto(`/desk/tax/doc/${W2}`);
  await expect(page.getByTestId("status-only")).toBeVisible();
  await page.getByTestId("role-select").selectOption("preparer");
  await page.getByRole("button", { name: "Switch" }).click();
  await expect(page).toHaveURL(new RegExp(`/desk/tax/doc/${W2}$`));
  await expect(page.getByTestId("check")).toBeVisible();
});

for (const [name, size] of [["laptop", LAPTOP], ["tablet", TABLET]] as const) {
  test(`layout works on a ${name}`, async ({ page, context, baseURL }) => {
    await as(context, "preparer", baseURL!);
    await page.setViewportSize(size);
    await page.goto("/desk/tax");
    expect(await noSideScroll(page)).toBe(true);
    await page.goto(`/desk/tax/doc/${W2}`);
    const photo = await page.getByTestId("photo").boundingBox();
    const check = await page.getByTestId("check").boundingBox();
    expect(photo && check).toBeTruthy();
    if (name === "laptop") expect(photo!.x + photo!.width).toBeLessThanOrEqual(check!.x + 1); // side by side
    else expect(photo!.y + photo!.height).toBeLessThanOrEqual(check!.y + 1); // stacked
    expect(await noSideScroll(page)).toBe(true);
    const confirm = field(page, "box2").getByTestId("confirm");
    const box = await confirm.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(34);
  });
}
