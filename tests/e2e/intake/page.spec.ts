// AD-031: the calculator sends a real request to POST /api/intake/quote on a demo server (servers.ts): one work item
// and one email (the memory mailer) per request, also on a double tap, in English and Spanish, and nothing of the
// request in the server's output. Then the route's answers over HTTP, and a production server with no settings.
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { TURNSTILE_DUMMY_TOKEN } from "../../../apps/web/src/lib/intake/turnstile.ts";
import { bareTest, expect, test } from "./servers.ts";

type Status = { workItems: number; transit: number; delivered: number; emails: number };

const statusOf = async (base: string, requestId: string): Promise<Status> => (await fetch(`${base}/api/intake/demo?requestId=${requestId}`)).json();

/** Counts the page's POSTs to the intake. */
function countIntakePosts(page: Page) {
  const calls = { n: 0 };
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/intake/quote") calls.n += 1; });
  return calls;
}

const FLOWS = [
  { lang: "en", path: "/q/demo?type=renters", name: "Quillon Logmarker", phone: "831 555 0199", digits: "8315550199" },
  { lang: "es", path: "/q/demo?lang=es&type=auto", name: "Ximena Registromarca", phone: "(831) 555-0177", digits: "8315550177" },
] as const;

for (const f of FLOWS) {
  test(`the calculator sends one request, even on a double tap (${f.lang})`, async ({ page, server }) => {
    const posts = countIntakePosts(page);
    await page.goto(f.path);
    await page.locator('[data-action="see-estimate"]').click();
    await expect(page.getByTestId("range")).toBeVisible();
    await page.locator('[data-action="request"]').click();
    await page.locator("#c-name").fill(f.name);
    await page.locator("#c-phone").fill(f.phone);
    // A double tap: two clicks in one go, before the page can re-render.
    await page.locator('[data-action="send"]').evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
    const done = page.locator('[data-screen="done"]');
    await expect(done).toBeVisible();
    const id = (await done.getAttribute("data-request-id"))!;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await expect.poll(() => statusOf(server.url, id)).toEqual({ workItems: 1, transit: 0, delivered: 1, emails: 1 });
    expect(posts.n).toBe(1);
    // The browser never sends a price, and nothing of the request reached the server's output.
    const logs = server.logs();
    for (const secret of [f.name, f.digits, f.phone, id]) expect(logs).not.toContain(secret);
  });
}

test.describe("POST /api/intake/quote over HTTP (demo server)", () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "API only: run once"));

  let n = 0;
  const send = (base: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}/api/intake/quote`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, "x-forwarded-for": `10.31.0.${++n}`, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const intake = (over: Record<string, unknown> = {}) => ({
    requestId: randomUUID(), office: "demo", answers: { line: "renters", zip: "95076", stuff: "20", liab: "100" },
    chosenCarrier: null, contact: { name: "Tobias Wiremarker", phone: "8315550111", best: "am" }, language: "en",
    source: "website", turnstileToken: TURNSTILE_DUMMY_TOKEN, ...over,
  });

  test("each answer: received (once per id), 400, 403 origin, 403 Turnstile, 404, 401 phone", async ({ server }) => {
    const ok = intake();
    for (let i = 0; i < 2; i++) {
      const r = await send(server.url, ok);
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ received: true, requestId: ok.requestId });
    }
    expect(await statusOf(server.url, ok.requestId)).toEqual({ workItems: 1, transit: 0, delivered: 1, emails: 1 });

    const answer = async (r: Response) => [r.status, await r.json()];
    expect(await answer(await send(server.url, "{oops"))).toEqual([400, { error: "invalid_input" }]);
    expect(await answer(await send(server.url, intake({ estimates: [{ carrier: "Carrier A", cents: 1, period: "month" }] })))).toEqual([400, { error: "invalid_input" }]);
    expect(await answer(await send(server.url, intake(), { origin: "https://evil.example" }))).toEqual([403, { error: "forbidden_origin" }]);
    expect(await answer(await send(server.url, intake({ turnstileToken: "made-up" })))).toEqual([403, { error: "turnstile_failed" }]);
    expect(await answer(await send(server.url, intake({ office: "no-such-office" })))).toEqual([404, { error: "not_found" }]);
    expect(await answer(await send(server.url, intake({ source: "phone", turnstileToken: undefined })))).toEqual([401, { error: "session_required" }]);

    const pre = await fetch(`${server.url}/api/intake/quote`, { method: "OPTIONS", headers: { origin: "https://agency.sample.example", "access-control-request-method": "POST" } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe("https://agency.sample.example");
    expect(server.logs()).not.toContain("Wiremarker");
    expect(server.logs()).not.toContain("8315550111");
  });

  test("429 after the per-address limit", async ({ server }) => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await send(server.url, intake(), { "x-forwarded-for": "10.32.0.1" })).status);
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[10]).toBe(429);
  });

  test("the demo counts refuse anything but a request id", async ({ server }) => {
    expect((await fetch(`${server.url}/api/intake/demo?requestId=x`)).status).toBe(400);
  });
});

bareTest.describe("a production server without intake settings", () => {
  // eslint-disable-next-line no-empty-pattern
  bareTest.beforeEach(({}, info) => bareTest.skip(info.project.name !== "desktop", "API only: run once"));

  bareTest("every request is 503 not_configured and the demo counts do not exist", async ({ server }) => {
    const r = await fetch(`${server.url}/api/intake/quote`, {
      method: "POST", headers: { "content-type": "application/json", origin: server.url },
      body: JSON.stringify({ requestId: randomUUID(), office: "demo" }),
    });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "not_configured" });
    expect((await fetch(`${server.url}/api/intake/demo?requestId=${randomUUID()}`)).status).toBe(404);
  });
});
