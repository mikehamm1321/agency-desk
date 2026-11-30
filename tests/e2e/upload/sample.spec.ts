// AD-036: in demo mode the home page opens the sample client's upload link, the upload page offers sample documents
// sent through the normal upload path, and the new-client form arrives filled in. None of it outside demo mode.
import { expect as plainExpect, test as plain } from "@playwright/test";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { COPY } from "../../../apps/web/src/lib/upload/copy.ts";
import { DEMO_COPY } from "../../../apps/web/src/lib/upload/demo-copy.ts";
import { createDemoUploads } from "../../../apps/web/src/lib/upload/demo.ts";
import { demoChecklist, DEMO_TOKENS } from "../../../apps/web/src/lib/upload/demo-data.ts";
import { isDemoMode, SAMPLE_CLIENT, SAMPLE_DOCS, sampleFormOf } from "../../../apps/web/src/lib/upload/samples.ts";
import { sniffType } from "../../../apps/web/src/lib/upload/filetype.ts";
import { UPLOAD_COOKIE } from "../../../apps/web/src/lib/upload/session.ts";
import { bareTest, expect, test } from "./servers.ts";
import { testIp } from "./files.ts";

const PUBLIC = resolve(__dirname, "../../../apps/web/public");
const UPLOAD_CARD = `Tax document upload, as the sample client ${SAMPLE_CLIENT.name}`;

plain("demo mode is AGENCY_DEMO=1 exactly", () => {
  plainExpect(isDemoMode({ AGENCY_DEMO: "1" })).toBe(true);
  for (const v of [undefined, "", "0", "true", "yes"]) plainExpect(isDemoMode({ AGENCY_DEMO: v })).toBe(false);
});

plain("the sample photos are committed, small, real JPEGs", () => {
  for (const d of SAMPLE_DOCS) {
    const file = resolve(PUBLIC, `.${d.src}`);
    plainExpect(statSync(file).size, d.src).toBeLessThan(400 * 1024);
    plainExpect(sniffType(new Uint8Array(readFileSync(file).subarray(0, 64))), d.src).toBe("image/jpeg");
  }
});

plain("a sample document ticks the next item for its own form; any other file the next item in order", () => {
  const demo = createDemoUploads({ NODE_ENV: "production", AGENCY_DEMO: "1" });
  const list = demoChecklist(new Date().toISOString());
  const none = { items: [], files: 0 };
  // still to come: 1 (1099-NEC), 2 (1099-INT), 5 (W-2 Harborlight)
  plainExpect(demo.tick(none, list, "sample-w2.jpg").items).toEqual([5]);
  plainExpect(demo.tick(none, list, "sample-1099-int.jpg").items).toEqual([2]);
  plainExpect(demo.tick(none, list, "sample-1099-nec.jpg").items).toEqual([1]);
  // A W-2 named any other way is not a sample: next in order.
  plainExpect(demo.tick(none, list, "my-w2.jpg").items).toEqual([1]);
  plainExpect(demo.tick(none, list).items).toEqual([1]);
  // No W-2 left to come: a sample W-2 still ticks the next item.
  plainExpect(demo.tick({ items: [5], files: 1 }, list, "sample-w2.jpg").items).toEqual([1, 5]);
  plainExpect(sampleFormOf("sample-w2.jpg")).toBe("W-2");
  plainExpect(sampleFormOf("Sample-W2.jpg")).toBeNull();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": testIp() });
});

test("from home, one click opens the sample client's upload page; one more sends a sample W-2 and shows it received", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: UPLOAD_CARD }).click();
  await page.waitForURL(/\/u\/s$/);
  await expect(page.getByTestId("office-name")).toHaveText("Sample Tax Office");

  const items = page.getByTestId("checklist-item");
  await expect(items).toHaveCount(5);
  await expect(page.locator('[data-testid="checklist-item"][data-received="true"]')).toHaveCount(2);
  const harborlight = items.filter({ hasText: "Harborlight Logistics LLC" });
  await expect(harborlight).toContainText(COPY.en.needed);

  await expect(page.getByTestId("sample-docs")).toContainText(COPY.en.sampleH);
  const photo = page.waitForResponse((r) => new URL(r.url()).pathname === "/demo/w2.jpg");
  const sent = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/u/upload");
  await page.getByRole("button", { name: `${DEMO_COPY.en.sampleSend}: ${DEMO_COPY.en.sampleTitle("W-2", "Harborlight Logistics LLC")}` }).click();
  // The committed photo, then the same upload path as a picked file (which runs every check).
  expect((await photo).status()).toBe(200);
  expect([(await sent).status(), await (await sent).json()]).toEqual([200, { received: true }]);
  await expect(page.getByTestId("sent-item").first()).toHaveAttribute("data-state", "received");
  await expect(page.getByTestId("sent-item").first()).toContainText(COPY.en.received);
  await expect(page.getByTestId("upload-error")).toHaveCount(0);

  // The checklist ticks the W-2 line (the sample's own form) after a reload, and the 1099-NEC sample ticks its own.
  await page.reload();
  await expect(items.filter({ hasText: "Harborlight Logistics LLC" })).toContainText(COPY.en.received);
  await page.getByRole("button", { name: `${DEMO_COPY.en.sampleSend}: ${DEMO_COPY.en.sampleTitle("1099-NEC", "Granite Arch Transport Co.")}` }).click();
  await expect(page.getByTestId("sent-item").first()).toHaveAttribute("data-state", "received");
  await page.reload();
  await expect(items.filter({ hasText: "Granite Arch Transport Co." })).toContainText(COPY.en.received);
  await expect(items.filter({ hasText: "Juniper Hollow Community Bank" })).toContainText(COPY.en.needed);
});

test("the Spanish card opens the sample client in Spanish, with Spanish sample buttons; sign-up links stay", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "New client sign-up" })).toHaveAttribute("href", "/u/new/demo");
  await expect(page.getByRole("link", { name: "Registro de cliente nuevo" })).toHaveAttribute("href", "/u/new/demo?lang=es");
  await page.getByRole("link", { name: `Subir documentos de impuestos, como la clienta de muestra ${SAMPLE_CLIENT.name}` }).click();
  await page.waitForURL(/\/u\/s\?lang=es$/);
  await expect(page.getByRole("heading", { name: COPY.es.sampleH })).toBeVisible();
  await page.getByRole("button", { name: `${DEMO_COPY.es.sampleSend}: ${DEMO_COPY.es.sampleTitle("1099-INT", "Juniper Hollow Community Bank")}` }).click();
  await expect(page.getByTestId("sent-item").first()).toContainText(COPY.es.received);
});

test("the new-client form arrives filled in with the sample client, still editable, and Continue works at once", async ({ page }) => {
  await page.goto("/u/new/demo");
  await expect(page.getByLabel(COPY.en.name)).toHaveValue(SAMPLE_CLIENT.name);
  await expect(page.getByLabel(COPY.en.phone)).toHaveValue(SAMPLE_CLIENT.phone);
  await page.getByLabel(COPY.en.name).fill("Sam Example");
  await expect(page.getByLabel(COPY.en.name)).toHaveValue("Sam Example");
  await page.getByRole("button", { name: COPY.en.continue }).click();
  await page.waitForURL(/\/u\/s\?lang=en$/);
  await expect(page.getByTestId("pending-note")).toBeVisible();
  // A new client's page in demo mode still offers the samples.
  await expect(page.getByTestId("sample-docs")).toBeVisible();
});

bareTest.describe("a production server without AGENCY_DEMO", () => {
  bareTest("no sample client, sample link, sample documents or prefilled form", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.getByText("Being built. Nothing here handles real data yet.")).toBeVisible();
    const html = await page.content();
    for (const leak of [DEMO_TOKENS.valid, SAMPLE_CLIENT.name, "/u/new/demo", "sample-w2"]) expect(html, leak).not.toContain(leak);

    for (const path of ["/u/new/demo", `/u/${DEMO_TOKENS.valid}`, "/u/s"]) {
      await page.goto(path);
      await expect(page.getByText(COPY.en.goneP)).toBeVisible();
      await expect(page.getByTestId("sample-docs")).toHaveCount(0);
      await expect(page.locator("#nc-name")).toHaveCount(0);
      expect(await page.content(), path).not.toContain(SAMPLE_CLIENT.name);
    }
    // A sample sent by hand still finds no store.
    const up = await request.post("/u/upload", {
      multipart: { meta: JSON.stringify({ fileName: "sample-w2.jpg", mimeType: "image/jpeg", bytes: 3, language: "en" }), file: { name: "upload", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff]) } },
      headers: { cookie: `${UPLOAD_COOKIE}=${DEMO_TOKENS.valid}` },
    });
    expect(up.status()).toBe(503);
  });
});
