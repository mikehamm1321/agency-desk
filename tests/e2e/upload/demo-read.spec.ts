// AD-037: in demo mode a sample document, once received, is read by the tax office's reader (/api/demo-read) and the
// page shows what it found. Recorded read without a key (labelled so); live through @agency/extract with a key, here
// against a fake Claude API in this worker (fake-claude.ts: nothing leaves the machine); capped and rate limited; only
// the built-in samples; demo only. @agency/extract is ESM with import.meta, which Playwright's CommonJS loader cannot
// load, so the reader is tested through the built server's route, the way the page uses it.
import { expect as plainExpect, test as plain, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { COPY } from "../../../apps/web/src/lib/upload/copy.ts";
import { DEMO_COPY } from "../../../apps/web/src/lib/upload/demo-copy.ts";
import { docView, type DemoReply } from "../../../apps/web/src/lib/upload/demo-view.ts";
import { DEMO_TOKENS } from "../../../apps/web/src/lib/upload/demo-data.ts";
import { createDailyCap } from "../../../apps/web/src/lib/upload/rate-limit.ts";
import { ROSA, SAMPLE_IDS, SAMPLE_READS, type SampleId } from "../../../apps/web/src/lib/upload/sample-values.ts";
import { SAMPLE_DOCS } from "../../../apps/web/src/lib/upload/samples.ts";
import { DIFFER_IN } from "./fake-claude.ts";
import { bareTest, expect, liveTest, test } from "./servers.ts";
import { JPEG, testIp } from "./files.ts";

const PUBLIC = resolve(__dirname, "../../../apps/web/public");
const RECORDINGS = resolve(__dirname, "../../../apps/web/src/lib/upload/demo-recordings");
const photo = (id: SampleId) => readFileSync(resolve(PUBLIC, `.${SAMPLE_DOCS.find((d) => d.id === id)!.src}`));
const recording = (id: SampleId) => JSON.parse(readFileSync(resolve(RECORDINGS, `${id}.json`), "utf8")) as {
  synthetic: boolean; note: string; sha256: string; bytes: number; recordings: Array<{ synthetic: boolean; message: { id: string } }>;
};

interface Reply extends DemoReply { error?: string }

/** What the reply must carry for a sample: its printed values, every tax ID cut to its last four. */
function expectedValues(id: SampleId) {
  const { unreadable: _u, ...values } = structuredClone(SAMPLE_READS[id]);
  void _u;
  for (const k of ["employeeTin", "employerEin", "issuerTin", "recipientTin"]) {
    const v = values.boxes[k];
    if (typeof v === "string") values.boxes[k] = v.replace(/\d(?=(?:\D*\d){4})/g, "*");
  }
  return values;
}

const multipart = (sample: string, buffer: Buffer) => ({ sample, file: { name: "sample.jpg", mimeType: "image/jpeg", buffer } });
const cents = (v: unknown) => Math.round(Number(String(v).replace(/,/g, "")) * 100);

plain.describe("the sample documents", () => {
  plain("each photo is committed, under 400 KB, and is the file its recording names (sha256)", () => {
    for (const id of SAMPLE_IDS) {
      const bytes = photo(id);
      plainExpect(bytes.length, id).toBeLessThan(400 * 1024);
      plainExpect(bytes.length, id).toBe(recording(id).bytes);
      plainExpect(createHash("sha256").update(bytes).digest("hex"), `${id}: rebuild demo-recordings (build.ts)`).toBe(recording(id).sha256);
    }
  });

  plain("the W-2 hangs together: box 4 is 6.2% of box 3, box 6 is 1.45% of box 5, box 1 is box 5 less the 401(k)", () => {
    const b = SAMPLE_READS.w2.boxes;
    plainExpect(cents(b.box4)).toBe(Math.round(cents(b.box3) * 0.062));
    plainExpect(cents(b.box6)).toBe(Math.round(cents(b.box5) * 0.0145));
    const d = SAMPLE_READS.w2.groups.box12?.find((r) => r.code === "D");
    plainExpect(cents(b.box1)).toBe(cents(b.box5) - cents(d?.amount));
    plainExpect(cents(SAMPLE_READS.w2.groups.states?.[0]?.box16)).toBe(cents(b.box1));
    plainExpect(cents(SAMPLE_READS["1099-nec"].groups.states?.[0]?.box7)).toBe(cents(SAMPLE_READS["1099-nec"].boxes.box1a));
    plainExpect(b.employeeName).toBe(`${ROSA.first} ${ROSA.last}`);
  });

  plain("the demo recordings are synthetic, labelled so, and never a real reply", () => {
    for (const id of SAMPLE_IDS) {
      const raw = recording(id);
      plainExpect(raw.synthetic).toBe(true);
      plainExpect(raw.note).toContain("Not model output");
      plainExpect(raw.recordings).toHaveLength(3);
      for (const r of raw.recordings) {
        plainExpect(r.synthetic).toBe(true);
        plainExpect(r.message.id).toMatch(/^msg_synthetic_/);
      }
    }
  });

  plain("the daily cap counts per UTC day", () => {
    const cap = createDailyCap(1);
    const day = new Date("2027-02-01T17:00:00Z");
    plainExpect([cap.take(day), cap.take(day), cap.take(new Date("2027-02-02T00:00:01Z"))]).toEqual([true, false, true]);
  });

  plain("the panel's view: box order, money formatted, blanks counted, checks named, differing fields named", () => {
    const doc = (flags: Record<string, Array<"reads_disagree">> = {}, failures: DemoReply["documents"][number]["failures"] = []) => ({
      formType: "W-2" as const, status: "needs_check" as const, values: expectedValues("w2"), flags, failures,
    });
    const v = docView(doc())!;
    plainExpect(v.fields.map((f) => f.path).slice(0, 7)).toEqual(["employeeTin", "employerEin", "employerName", "controlNumber", "employeeName", "employeeAddress", "box1"]);
    plainExpect(v.fields.find((f) => f.path === "box1")).toMatchObject({ box: "Box 1", label: "Wages, tips, other compensation", value: "$39,634.94" });
    plainExpect(v.fields.find((f) => f.path === "employeeTin")?.value).toBe("***-**-6075");
    plainExpect(v.groups.map((g) => g.key)).toEqual(["box12", "box14a", "states"]);
    plainExpect(v.blanks).toBe(7); // boxes 7, 8, 10, 11, 13 statutory, 13 sick pay, and box 14b
    plainExpect(v.differ).toEqual([]);
    plainExpect(v.checks).toEqual(["format", "year", "ssTax", "medicareTax", "wageBase", "box1"].map((check) => ({ check, passed: true })));
    const off = docView(doc({ box2: ["reads_disagree"], box12: ["reads_disagree"] }, [{ path: "box4", check: "w2_ss_tax", flag: "check_failed" }]))!;
    plainExpect(off.differ).toEqual(["Box 2 (Federal income tax withheld)", "Box 12"]);
    plainExpect(off.checks.find((c) => c.check === "ssTax")?.passed).toBe(false);
  });
});

test.describe("POST /api/demo-read on the demo server (no key: the recorded read)", () => {
  for (const id of SAMPLE_IDS) {
    test(`${id}: gives back exactly the sample's values, tax IDs as the last four, live: false`, async ({ request }) => {
      const res = await request.post("/api/demo-read", { multipart: multipart(id, photo(id)), headers: { "x-forwarded-for": testIp() } });
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toContain("no-store");
      const body = (await res.json()) as Reply;
      expect([body.sample, body.live, body.why, body.status]).toEqual([id, false, "no_key", "read"]);
      expect(body.documents).toHaveLength(1);
      const doc = body.documents[0]!;
      expect([doc.status, doc.flags, doc.failures]).toEqual(["needs_check", {}, []]);
      expect(doc.values).toEqual(expectedValues(id));
      expect(JSON.stringify(body)).not.toContain(ROSA.ssn);
    });
  }

  test("only the built-in samples: unknown ids, other files and other shapes are refused", async ({ request }) => {
    const ip = { "x-forwarded-for": testIp() };
    const post = async (data: Parameters<typeof request.post>[1]) => {
      const res = await request.post("/api/demo-read", { ...data, headers: { ...ip, ...data?.headers } });
      return [res.status(), ((await res.json()) as Reply).error];
    };
    expect(await post({ multipart: multipart("w3", photo("w2")) })).toEqual([400, "unknown_sample"]);
    expect(await post({ multipart: multipart("__proto__", photo("w2")) })).toEqual([400, "unknown_sample"]);
    // A visitor's own photo, another sample's photo under this id, a photo one bit off: never read.
    expect(await post({ multipart: multipart("w2", JPEG) })).toEqual([400, "not_a_sample"]);
    expect(await post({ multipart: multipart("w2", photo("1099-nec")) })).toEqual([400, "not_a_sample"]);
    const almost = Buffer.from(photo("w2"));
    almost[almost.length - 3] = (almost[almost.length - 3] ?? 0) ^ 1;
    expect(await post({ multipart: multipart("w2", almost) })).toEqual([400, "not_a_sample"]);
    expect(await post({ data: { sample: "w2" } })).toEqual([400, "bad_request"]);
    expect(await post({ multipart: { sample: "w2" } })).toEqual([400, "bad_request"]);
  });
});

liveTest.describe("POST /api/demo-read with a key (a fake Claude API)", () => {
  liveTest("the read is live: Claude Opus 5.5, three calls (find the form, two reads), live: true", async ({ request, fakeClaude }) => {
    fakeClaude.mode = "ok";
    const before = fakeClaude.calls.length;
    const res = await request.post("/api/demo-read", { multipart: multipart("w2", photo("w2")), headers: { "x-forwarded-for": testIp() } });
    const body = (await res.json()) as Reply;
    expect([res.status(), body.live, body.why, body.status]).toEqual([200, true, undefined, "read"]);
    const calls = fakeClaude.calls.slice(before);
    expect(calls.map((c) => [c.model, c.purpose, c.sample])).toEqual([
      ["claude-opus-5-5", "classify", "w2"], ["claude-opus-5-5", "read", "w2"], ["claude-opus-5-5", "read", "w2"],
    ]);
    expect(body.documents[0]?.values).toEqual(expectedValues("w2"));
    expect(JSON.stringify(body)).not.toContain(ROSA.ssn);
  });

  liveTest("when the two reads differ, the reply flags the field", async ({ request, fakeClaude }) => {
    fakeClaude.mode = "second_read_differs";
    try {
      const body = (await (await request.post("/api/demo-read", { multipart: multipart("1099-int", photo("1099-int")), headers: { "x-forwarded-for": testIp() } })).json()) as Reply;
      expect(body.live).toBe(true);
      expect(body.documents[0]?.flags).toEqual({ [DIFFER_IN["1099-int"].path]: ["reads_disagree"] });
      expect(docView(body.documents[0]!)?.differ).toEqual(["Box 1 (Interest income)"]);
    } finally {
      fakeClaude.mode = "ok";
    }
  });

  liveTest("a live read that fails gives the recorded read, saying so", async ({ request, fakeClaude }) => {
    fakeClaude.mode = "unauthorized";
    try {
      const body = (await (await request.post("/api/demo-read", { multipart: multipart("1099-nec", photo("1099-nec")), headers: { "x-forwarded-for": testIp() } })).json()) as Reply;
      expect([body.live, body.why, body.status]).toEqual([false, "live_failed", "read"]);
      expect(body.documents[0]?.values).toEqual(expectedValues("1099-nec"));
    } finally {
      fakeClaude.mode = "ok";
    }
  });

  liveTest("live reads are capped: 10 an hour per visitor, 60 a day per server; past either, the recorded read", async ({ request, fakeClaude }) => {
    liveTest.setTimeout(120_000);
    fakeClaude.mode = "ok";
    const read = async (ip: string) => (await (await request.post("/api/demo-read", { multipart: multipart("1099-int", photo("1099-int")), headers: { "x-forwarded-for": ip } })).json()) as Reply;
    const visitor = testIp();
    const mine: Reply[] = [];
    for (let i = 0; i < 11; i++) mine.push(await read(visitor));
    expect(mine.slice(0, 10).every((r) => r.live)).toBe(true);
    expect([mine[10]?.live, mine[10]?.why]).toEqual([false, "limit"]);
    expect(mine[10]?.documents[0]?.values).toEqual(expectedValues("1099-int"));
    // Other visitors read live until the server's 60 for the day are used (the earlier tests used some), then no one does.
    let live = 0;
    for (let v = 0; v < 6 && live < 60; v++) {
      const ip = testIp();
      for (let i = 0; i < 10; i++) if ((await read(ip)).live) live++;
    }
    const after = await read(testIp());
    expect([after.live, after.why]).toEqual([false, "limit"]);
    const liveCalls = fakeClaude.calls.filter((c) => c.purpose === "classify").length;
    expect(liveCalls).toBeLessThanOrEqual(61); // the failed read above is one of these
  });
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": testIp() });
});

/** Opens the sample client's upload link (it sets the upload cookie), then the page in a language. */
async function openSampleClient(page: Page, lang: "en" | "es") {
  await page.goto(`/u/${DEMO_TOKENS.valid}`);
  await page.waitForURL(/\/u\/s/);
  await page.goto(`/u/s?lang=${lang}`);
}

test("a sample W-2 is sent, then the office's view shows every box the reader found, labelled a recorded read", async ({ page }) => {
  await openSampleClient(page, "en");
  const card = page.getByTestId("sample-card").filter({ hasText: "Rosa's W-2 from Harborlight Logistics LLC" });
  await expect(card).toContainText("Wage and Tax Statement, 2026");
  await expect(page.getByTestId("read-panel")).toHaveCount(0);
  const read = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/demo-read");
  await card.getByRole("button", { name: /^Send this document/ }).click();
  await expect(page.getByTestId("read-progress")).toBeVisible();
  expect((await read).status()).toBe(200);

  const panel = page.getByTestId("read-panel");
  await expect(panel).toHaveAttribute("data-status", "done");
  await expect(panel).toHaveAttribute("data-live", "false");
  await expect(page.getByTestId("read-badge")).toHaveText(DEMO_COPY.en.recordedBadge);
  await expect(page.getByTestId("read-source")).toHaveText(DEMO_COPY.en.recordedNote.no_key);
  await expect(page.getByTestId("read-found")).toHaveText("Found: Form W-2, Wage and Tax Statement, 2026");
  await expect(page.getByTestId("read-agree")).toHaveText(DEMO_COPY.en.agree);
  await expect(page.locator('[data-testid="read-check"][data-passed="false"]')).toHaveCount(0);
  await expect(page.getByTestId("read-check")).toHaveCount(6);

  // Each value equals the sample's printed value: money formatted, tax IDs as the last four only.
  const value = (path: string) => panel.locator(`[data-testid="read-field"][data-path="${path}"] [data-testid="read-value"]`).first();
  const b = SAMPLE_READS.w2.boxes;
  for (const k of ["box1", "box2", "box3", "box4", "box5", "box6"]) await expect(value(k)).toHaveText(`$${b[k]}`);
  await expect(value("employeeTin")).toHaveText("***-**-6075");
  await expect(value("employerEin")).toHaveText("**-***8263");
  await expect(value("employeeName")).toHaveText("Rosa Ejemplo");
  await expect(value("box13Retirement")).toHaveText(DEMO_COPY.en.checked);
  await expect(value("box12.0.code")).toHaveText("D");
  await expect(value("box12.0.amount")).toHaveText("$1,651.46");
  await expect(value("states.0.box17")).toHaveText("$1,042.18");
  expect(await panel.textContent()).not.toContain(ROSA.ssn);
  await expect(page.getByTestId("read-photo")).toHaveAttribute("src", "/demo/w2.jpg");
  await expect(page.getByTestId("open-desk")).toHaveAttribute("href", "/desk/tax");
  await expect(page.getByTestId("own-file-note")).toHaveCount(0);
  // The checklist line for Harborlight's W-2 ticks at once, without a reload; the read panel stays.
  const line = page.getByTestId("checklist-item").filter({ hasText: "Harborlight Logistics LLC" });
  await expect(line).toHaveAttribute("data-received", "true");
  await expect(line).toContainText(COPY.en.received);
  await expect(panel).toHaveAttribute("data-status", "done");
});

test("in Spanish the 1099-NEC sample reads the same, with Spanish words", async ({ page }) => {
  await openSampleClient(page, "es");
  const card = page.getByTestId("sample-card").filter({ hasText: "El 1099-NEC de Rosa, de Granite Arch Transport Co." });
  await card.getByRole("button", { name: /^Enviar este documento/ }).click();
  await expect(page.getByTestId("read-panel")).toHaveAttribute("data-status", "done");
  await expect(page.getByRole("heading", { name: DEMO_COPY.es.panelH })).toBeVisible();
  await expect(page.getByTestId("read-badge")).toHaveText(DEMO_COPY.es.recordedBadge);
  await expect(page.getByTestId("read-agree")).toHaveText(DEMO_COPY.es.agree);
  await expect(page.locator('[data-testid="read-field"][data-path="box1a"] [data-testid="read-value"]')).toHaveText("$8,450.00");
  await expect(page.locator('[data-testid="read-field"][data-path="recipientTin"] [data-testid="read-value"]')).toHaveText("***-**-6075");
});

test("a visitor's own file is received but never read, and the page says so in one line", async ({ page }) => {
  await openSampleClient(page, "en");
  const reads: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/demo-read") reads.push(r.url()); });
  await page.getByTestId("file-input").setInputFiles({ name: "my-w2.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await expect(page.getByTestId("sent-item").first()).toHaveAttribute("data-state", "received");
  await expect(page.getByTestId("own-file-note")).toHaveText(DEMO_COPY.en.ownFile);
  await expect(page.getByTestId("read-panel")).toHaveCount(0);
  expect(reads).toEqual([]);
  // Sent by hand, the same photo is refused by the reader.
  const res = await page.request.post("/api/demo-read", { multipart: { sample: "w2", file: { name: "w2.jpg", mimeType: "image/jpeg", buffer: JPEG } } });
  expect([res.status(), await res.json()]).toEqual([400, { error: "not_a_sample" }]);
  expect(COPY.en.sampleH).toBe("Try a sample document");
});

bareTest.describe("a production server without AGENCY_DEMO", () => {
  bareTest("/api/demo-read is 404 and the reader never runs", async ({ request }) => {
    const res = await request.post("/api/demo-read", { multipart: { sample: "w2", file: { name: "w2.jpg", mimeType: "image/jpeg", buffer: photo("w2") } } });
    expect([res.status(), await res.json()]).toEqual([404, { error: "not_found" }]);
    expect(res.headers()["cache-control"]).toContain("no-store");
  });
});
