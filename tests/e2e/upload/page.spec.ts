// The client upload page in a browser, on a phone and a desktop, against the in-memory demo store (servers.ts).
import type { Page, Request } from "@playwright/test";
import { UPLOAD_COOKIE } from "../../../apps/web/src/lib/upload/session.ts";
import { bareTest, expect, test } from "./servers.ts";
import { COPY } from "../../../apps/web/src/lib/upload/copy.ts";
import { DEMO_TOKENS } from "../../../apps/web/src/lib/upload/demo-data.ts";
import { FAKE_JPEG, FILE_NAMES, JPEG, MARKERS, PDF, oversize, testIp } from "./files.ts";
import { recordLangAtFirstPaint } from "../quote/helpers.ts";

const GONE = COPY.en.goneP;
const OFFICE = "Sample Tax Office";
/** the demo office's made-up phone, and the tel: address its link dials */
const PHONE = "(555) 010-0100";
const TEL = "tel:+15550100100";

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": testIp() });
});

/** Everything the page holds: the full HTML (Next's router data included), visible text, attributes and inputs. */
async function pageText(page: Page) {
  const html = await page.content();
  const rest = await page.evaluate(() => {
    const attrs = [...document.querySelectorAll("*")].flatMap((el) => [...el.attributes].map((a) => a.value));
    const values = [...document.querySelectorAll("input")].map((i) => i.value);
    return [document.body.innerText, ...attrs, ...values].join("\n");
  });
  return `${html}\n${rest}`;
}

/** What a request carries, apart from the Cookie header (where the httpOnly upload cookie travels by design). */
async function requestText(r: Request) {
  const headers = Object.entries(await r.allHeaders()).filter(([k]) => k.toLowerCase() !== "cookie").map(([k, v]) => `${k}: ${v}`);
  return [r.url(), ...headers, r.postDataBuffer()?.toString("latin1") ?? ""].join("\n");
}

async function chooseFile(page: Page, name: string, mimeType: string, buffer: Buffer, via: "photo" | "file" = "file") {
  if (via === "photo") {
    await page.getByTestId("photo-input").setInputFiles({ name, mimeType, buffer });
    return;
  }
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: COPY.en.chooseFile }).click();
  await (await chooser).setFiles({ name, mimeType, buffer });
}

test("a valid link shows the office and the checklist, uploads a photo and a PDF, and shows Received", async ({ page }) => {
  const all: Request[] = [];
  page.on("request", (r) => { all.push(r); });
  const res = await page.goto(`/u/${DEMO_TOKENS.valid}`);
  expect(res?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe("/u/s");
  expect(res?.headers()["cache-control"] ?? "").not.toContain("public");
  // The served HTML of /u/s, router data included, has no token.
  expect(await res!.text()).not.toContain(DEMO_TOKENS.valid);
  await expect(page.getByTestId("office-name")).toHaveText("Sample Tax Office");
  await expect(page.getByRole("heading", { name: COPY.en.hello })).toBeVisible();

  const items = page.getByTestId("checklist-item");
  await expect(items).toHaveCount(5); // the form marked not needed (1098-E) is left out
  await expect(items.nth(0)).toContainText("W-2");
  await expect(items.nth(0)).toContainText("W-2 (wages from your employer)");
  await expect(items.nth(1)).toContainText("1099-NEC (pay for contract work)");
  await expect(items.nth(0)).toContainText("Valley Fresh Produce LLC");
  await expect(items.nth(0)).toContainText(COPY.en.received);
  await expect(items.nth(1)).toContainText("1099-NEC");
  await expect(items.nth(1)).toContainText(COPY.en.needed);
  await expect(items.nth(3)).toContainText("1098 (mortgage interest)");
  await expect(items.nth(3)).toContainText(COPY.en.received);
  await expect(page.getByText("1098-E")).toHaveCount(0);

  await expect(page.getByRole("button", { name: COPY.en.takePhoto })).toBeVisible();
  await expect(page.getByRole("button", { name: COPY.en.takePhoto })).toHaveAccessibleDescription(COPY.en.hint);
  await expect(page.getByRole("button", { name: COPY.en.chooseFile })).toHaveAccessibleDescription(COPY.en.hint);
  await expect(page.getByTestId("photo-input")).toHaveAttribute("capture", "environment");
  // The privacy note comes before the buttons, at body size.
  expect(await page.getByTestId("privacy-note").evaluate((p) => {
    const btn = document.querySelector("button[aria-describedby='upload-hint']")!;
    return !!(p.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING) && parseFloat(getComputedStyle(p).fontSize) >= 14;
  })).toBe(true);
  await expect(page.getByTestId("privacy-note")).toHaveText(COPY.en.privacy(OFFICE));

  await chooseFile(page, FILE_NAMES.jpeg, "image/jpeg", JPEG, "photo");
  const sent = page.getByTestId("sent-item");
  await expect(sent.nth(0)).toHaveAttribute("data-state", "received");
  await expect(sent.nth(0)).toContainText(`${COPY.en.fileLabel(1, false)}`);
  await expect(sent.nth(0)).toContainText(COPY.en.received);

  await chooseFile(page, FILE_NAMES.pdf, "application/pdf", PDF);
  await expect(sent.nth(1)).toHaveAttribute("data-state", "received");
  await expect(sent.nth(1)).toContainText(COPY.en.fileLabel(2, true));
  await expect(page.getByTestId("done-note")).toHaveText(COPY.en.doneNote);
  await expect(page.getByTestId("upload-error")).toHaveCount(0);

  // After upload: no token, no file name, nothing read from a file anywhere in the page, Next's data included.
  const text = await pageText(page);
  for (const secret of [DEMO_TOKENS.valid, FILE_NAMES.jpeg, FILE_NAMES.pdf, MARKERS.wages, MARKERS.tin, MARKERS.name]) {
    expect(text, "page must not show it").not.toContain(secret);
  }
  expect(all[0]!.url()).toContain(`/u/${DEMO_TOKENS.valid}`);
  const after = all.slice(1);
  // No request after the redirect carries the token (outside the httpOnly cookie), and none is a redirect target.
  expect(after.some((r) => r.url().endsWith("/u/upload"))).toBe(true);
  for (const r of after) expect(await requestText(r)).not.toContain(DEMO_TOKENS.valid);
  expect(await page.evaluate(() => [location.href, document.referrer].join(" "))).not.toContain(DEMO_TOKENS.valid);
});

test("the upload cookie is httpOnly, Lax, on /u, for two hours", async ({ page, context }) => {
  await page.goto(`/u/${DEMO_TOKENS.valid}`);
  const [cookie] = (await context.cookies()).filter((c) => c.name === UPLOAD_COOKIE);
  expect(cookie).toMatchObject({ value: DEMO_TOKENS.valid, path: "/u", httpOnly: true, sameSite: "Lax" });
  expect(cookie!.expires * 1000 - Date.now()).toBeGreaterThan(7100 * 1000);
  expect(cookie!.expires * 1000 - Date.now()).toBeLessThanOrEqual(7200 * 1000);
  expect(await page.evaluate(() => document.cookie)).not.toContain(DEMO_TOKENS.valid);
});

test("no cookie, a bad cookie or a cookie for a dead link: the same no-longer-works page", async ({ page, context, baseURL }) => {
  const seen = new Set<string>();
  for (const value of [null, "garbage", "x".repeat(43), DEMO_TOKENS.expired, DEMO_TOKENS.revoked]) {
    await context.clearCookies();
    if (value) await context.addCookies([{ name: UPLOAD_COOKIE, value, url: `${baseURL}/u` }]);
    const res = await page.goto("/u/s");
    expect(res?.status(), String(value)).toBe(404);
    await expect(page.getByText(GONE)).toBeVisible();
    seen.add(await page.getByTestId("link-gone").innerHTML());
  }
  expect(seen.size).toBe(1);
});

test("the upload response says only that the file was received", async ({ page }) => {
  await page.goto(`/u/${DEMO_TOKENS.valid}`);
  const response = page.waitForResponse((r) => r.url().endsWith("/u/upload"));
  await chooseFile(page, FILE_NAMES.jpeg, "image/jpeg", JPEG);
  const r = await response;
  expect(r.status()).toBe(200);
  expect(await r.text()).toBe('{"received":true}');
  expect(await requestText(r.request())).not.toContain(DEMO_TOKENS.valid);
});

test("a wrong file type and an oversize file are refused with plain messages", async ({ page }) => {
  await page.goto(`/u/${DEMO_TOKENS.valid}`);
  await chooseFile(page, "w2-photo.jpg", "image/jpeg", FAKE_JPEG);
  await expect(page.getByTestId("upload-error")).toHaveText(COPY.en.errors.wrong_type(OFFICE));
  await expect(page.getByTestId("upload-error")).toHaveAttribute("role", "alert");
  // Announced once: no live region around the alert as well.
  expect(await page.getByTestId("upload-error").evaluate((e) => !!e.parentElement?.closest("[aria-live]"))).toBe(false);
  await chooseFile(page, "huge.jpg", "image/jpeg", oversize());
  await expect(page.getByTestId("upload-error")).toHaveText(COPY.en.errors.too_large(OFFICE));
  await expect(page.getByTestId("sent-item")).toHaveCount(0);
});

test("a file that fails to send says which one, and what to do next, with the agency's phone as a link", async ({ page }) => {
  await page.goto(`/u/${DEMO_TOKENS.valid}`);
  await page.route("**/u/upload", (route) => route.abort("internetdisconnected"));
  await chooseFile(page, FILE_NAMES.jpeg, "image/jpeg", JPEG, "photo");
  await expect(page.getByTestId("upload-error")).toHaveText(`${COPY.en.fileLabel(1, false)}: ${COPY.en.errors.network(OFFICE, PHONE)}`);
  await expect(page.getByTestId("upload-error")).toContainText(`call ${OFFICE} at ${PHONE}.`);
  await expect(page.getByTestId("upload-error").getByRole("link", { name: PHONE })).toHaveAttribute("href", TEL);
  await expect(page.getByTestId("sent-item")).toHaveCount(0);
});

test("a server error in Spanish gives the agency's phone as a link", async ({ page }) => {
  await page.goto(`/u/${DEMO_TOKENS.valid}?lang=es`);
  await page.route("**/u/upload", (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"server_error"}' }));
  await page.getByTestId("photo-input").setInputFiles({ name: FILE_NAMES.jpeg, mimeType: "image/jpeg", buffer: JPEG });
  await expect(page.getByTestId("upload-error")).toHaveText(`${COPY.es.fileLabel(1, false)}: ${COPY.es.errors.server_error(OFFICE, PHONE)}`);
  await expect(page.getByTestId("upload-error")).toContainText(`llame a ${OFFICE} al ${PHONE}.`);
  await expect(page.getByTestId("upload-error").getByRole("link", { name: PHONE })).toHaveAttribute("href", TEL);
});

test("expired, revoked, used-up, unknown and malformed links all look the same", async ({ page }) => {
  const seen = new Set<string>();
  for (const token of [DEMO_TOKENS.expired, DEMO_TOKENS.revoked, DEMO_TOKENS.usedUp, "unknownLinkUnknownLinkUnknownLinkUnknownLin", "short"]) {
    const set: string[] = [];
    page.on("response", (r) => { const c = r.headers()["set-cookie"]; if (c) set.push(c); });
    const res = await page.goto(`/u/${token}`);
    expect(res?.status(), token).toBe(404);
    expect(new URL(page.url()).pathname).toBe("/u/gone");
    expect(set, "nothing is set for a dead link").toEqual([]);
    page.removeAllListeners("response");
    await expect(page.getByTestId("link-gone")).toBeVisible();
    await expect(page.getByText(GONE)).toBeVisible();
    await expect(page.getByText(COPY.es.goneP)).toBeVisible();
    seen.add(`${await page.title()}|${await page.getByTestId("link-gone").innerHTML()}`);
    if (token.length >= 32) expect(await pageText(page)).not.toContain(token);
    expect((await page.context().cookies()).filter((c) => c.name === UPLOAD_COOKIE)).toEqual([]);
  }
  expect(seen.size).toBe(1);
});

test("Spanish: a Spanish link opens in Spanish, ?lang=es works, and the toggle switches", async ({ page }) => {
  const firstLang = await recordLangAtFirstPaint(page);
  await page.goto(`/u/${DEMO_TOKENS.spanish}`);
  await expect(page.getByRole("heading", { name: COPY.es.hello })).toBeVisible();
  await expect(page.getByRole("button", { name: COPY.es.takePhoto })).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("lang", "es");
  expect(await firstLang()).toBe("es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByTestId("checklist-item").nth(0)).toContainText("W-2 (sueldos de su empleador)");

  await page.goto(`/u/${DEMO_TOKENS.valid}?lang=es`);
  await expect(page.getByRole("button", { name: COPY.es.chooseFile })).toBeVisible();
  await expect(page.getByTestId("checklist-item").nth(1)).toContainText(COPY.es.needed);
  await page.getByTestId("photo-input").setInputFiles({ name: FILE_NAMES.jpeg, mimeType: "image/jpeg", buffer: JPEG });
  await expect(page.getByTestId("sent-item").first()).toContainText(`${COPY.es.fileLabel(1, false)}`);
  await expect(page.getByTestId("sent-item").first()).toContainText(COPY.es.received);
  await page.getByTestId("photo-input").setInputFiles({ name: "x.jpg", mimeType: "image/jpeg", buffer: FAKE_JPEG });
  await expect(page.getByTestId("upload-error")).toHaveText(COPY.es.errors.wrong_type(OFFICE));

  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("button", { name: COPY.en.chooseFile })).toBeVisible();
  await expect(page.getByRole("button", { name: "English", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "English", exact: true })).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: "Español", exact: true })).toHaveAttribute("lang", "es");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("touch targets on the upload and new-client pages are at least 44px, with nothing scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  for (const path of [`/u/${DEMO_TOKENS.valid}`, "/u/new/demo", "/u/new/demo?lang=es"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const small = await page.locator("button:visible, select:visible, input:visible").evaluateAll((els) =>
      els.map((e) => { const r = e.getBoundingClientRect(); return { e: (e.textContent || (e as HTMLInputElement).name).trim(), h: r.height, w: r.width }; })
        .filter((x) => x.h < 44 || x.w < 44));
    expect(small, path).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
  }
});

test("control borders on the upload pages use the --control token, not the faint divider", async ({ page }) => {
  await page.goto("/u/new/demo");
  const [control, border] = await page.locator("#nc-name").evaluate((el) => [
    getComputedStyle(document.documentElement).getPropertyValue("--control").trim(),
    getComputedStyle(el).borderTopColor,
  ]);
  expect(control).toMatch(/^#[0-9a-f]{6}$/i);
  const hex = (c: string) => `#${c.match(/\d+/g)!.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
  expect(hex(border)).toBe(control.toLowerCase());
});

test("a new client signs up, lands on their own link, and their upload is received and held", async ({ page }) => {
  await page.goto("/u/new/demo");
  await expect(page.getByRole("heading", { name: COPY.en.newH })).toBeVisible();
  await expect(page.getByTestId("required-note")).toHaveText(COPY.en.required);
  // Demo mode arrives filled in with the sample client (sample.spec.ts); empty it to see the checks.
  await page.getByLabel(COPY.en.name).fill("");
  await page.getByLabel(COPY.en.phone).fill("");
  await page.getByRole("button", { name: COPY.en.continue }).click();
  await expect(page.getByText(COPY.en.errName)).toBeVisible();
  await expect(page.getByText(COPY.en.errPhone)).toBeVisible();
  await expect(page.getByLabel(COPY.en.name)).toBeFocused();
  await expect(page.getByLabel(COPY.en.phone)).toHaveAccessibleDescription(`Error: ${COPY.en.errPhone}`);

  await page.getByLabel(COPY.en.name).fill("Sam Example");
  await page.getByLabel(COPY.en.phone).fill("(831) 555-0100");
  await page.getByLabel(COPY.en.email).fill("not-an-email");
  await page.getByRole("button", { name: COPY.en.continue }).click();
  await expect(page.getByText(COPY.en.errEmail)).toBeVisible();
  await page.getByLabel(COPY.en.email).fill("");
  await page.getByLabel(COPY.en.language).selectOption("es");
  await page.getByRole("button", { name: COPY.en.continue }).click();

  await page.waitForURL(/\/u\/s\?lang=en$/);
  await expect(page.getByTestId("pending-note")).toHaveText(COPY.en.pending("Sample Tax Office"));
  await expect(page.getByText(COPY.en.checklistEmpty)).toBeVisible();
  await page.getByTestId("photo-input").setInputFiles({ name: FILE_NAMES.jpeg, mimeType: "image/jpeg", buffer: JPEG });
  await expect(page.getByTestId("sent-item").first()).toHaveAttribute("data-state", "received");
  const token = (await page.context().cookies()).find((c) => c.name === UPLOAD_COOKIE)!.value;
  // Demo mode: a signed link (lib/upload/demo.ts), still in the shape every token has.
  expect(token).toMatch(/^[A-Za-z0-9_-]{75}$/);
  expect(await pageText(page)).not.toContain(token);
  expect(await pageText(page)).not.toContain("Sam Example");
});

test("a new-client send that fails names the agency and says what to do", async ({ page }) => {
  await page.goto("/u/new/demo");
  await page.route("**/api/upload/new-client", (route) => route.abort("internetdisconnected"));
  await page.getByLabel(COPY.en.name).fill("Sam Example");
  await page.getByLabel(COPY.en.phone).fill("(831) 555-0100");
  await page.getByRole("button", { name: COPY.en.continue }).click();
  await expect(page.getByTestId("new-client-error")).toHaveText(COPY.en.errors.network(OFFICE, PHONE));
  await expect(page.getByTestId("new-client-error").getByRole("link", { name: PHONE })).toHaveAttribute("href", TEL);
});

test("the new-client page in Spanish, and an unknown office", async ({ page }) => {
  const firstLang = await recordLangAtFirstPaint(page);
  await page.goto("/u/new/demo?lang=es");
  await expect(page.getByRole("heading", { name: COPY.es.newH })).toBeVisible();
  await expect(page.getByLabel(COPY.es.phone)).toBeVisible();
  expect(await firstLang()).toBe("es");
  const res = await page.goto("/u/new/nowhere");
  expect(res?.status()).toBe(404);
  await expect(page.getByText(COPY.en.officeGoneP)).toBeVisible();
});

test.describe("a Spanish browser (Accept-Language: es-MX)", () => {
  test.use({ locale: "es-MX", extraHTTPHeaders: { "accept-language": "es-MX,es;q=0.9" } });

  test("the new-client page opens in Spanish, with <html lang> es on first paint", async ({ page }) => {
    const firstLang = await recordLangAtFirstPaint(page);
    await page.goto("/u/new/demo");
    await expect(page.getByRole("heading", { name: COPY.es.newH })).toBeVisible();
    expect(await firstLang()).toBe("es");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
  });

  test("an English link still opens in the link's language", async ({ page }) => {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": testIp(), "accept-language": "es-MX,es;q=0.9" });
    await page.goto(`/u/${DEMO_TOKENS.valid}`);
    await expect(page.getByRole("heading", { name: COPY.en.hello })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});

bareTest.describe("a production server with no store configured", () => {
  bareTest("every upload page says the link no longer works and nothing is set", async ({ page, context }) => {
    for (const path of [`/u/${DEMO_TOKENS.valid}`, "/u/s", "/u/new/demo"]) {
      await page.goto(path);
      await expect(page.getByText(GONE)).toBeVisible();
      await expect(page.getByText(COPY.es.goneP)).toBeVisible();
      await expect(page.getByTestId("photo-input")).toHaveCount(0);
    }
    expect(await context.cookies()).toEqual([]);
  });

  bareTest("upload routes answer 503 not_configured with no detail", async ({ request }) => {
    const up = await request.post("/u/upload", { multipart: { meta: "{}", file: { name: "a", mimeType: "image/jpeg", buffer: JPEG } }, headers: { cookie: `${UPLOAD_COOKIE}=${DEMO_TOKENS.valid}` } });
    expect([up.status(), await up.text()]).toEqual([503, '{"error":"not_configured"}']);
    const nc = await request.post("/api/upload/new-client", { data: { office: "demo", name: "A", phone: "8315550100", language: "en" } });
    expect([nc.status(), await nc.text()]).toEqual([503, '{"error":"not_configured"}']);
  });
});
