// GET /u/<token>, POST /u/upload and POST /api/upload/new-client against a demo server (servers.ts).
import type { APIRequestContext } from "@playwright/test";
import { UPLOAD_COOKIE } from "../../../apps/web/src/lib/upload/session.ts";
import { expect, test } from "./servers.ts";
import { DEMO_TOKENS } from "../../../apps/web/src/lib/upload/demo-data.ts";
import { FAKE_JPEG, FILE_NAMES, GIF, HEIC, JPEG, MARKERS, PDF, PNG, oversize, testIp } from "./files.ts";

function upload(request: APIRequestContext, token: string | null, buffer: Buffer, opts: { mimeType?: string; declared?: number; meta?: string } = {}) {
  const mimeType = opts.mimeType ?? "image/jpeg";
  const meta = opts.meta ?? JSON.stringify({ fileName: FILE_NAMES.jpeg, mimeType, bytes: opts.declared ?? buffer.length, language: "en" });
  return request.post("/u/upload", {
    multipart: { meta, file: { name: "upload", mimeType, buffer } },
    headers: { "x-forwarded-for": testIp(), ...(token === null ? {} : { cookie: `${UPLOAD_COOKIE}=${token}` }) },
  });
}

const cookieToken = (setCookie: string | undefined) => setCookie?.match(new RegExp(`${UPLOAD_COOKIE}=([^;]+)`))?.[1] ?? null;

test.describe("GET /u/<token>", () => {
  test("a working link: 303 to /u/s with the cookie, and no token in the answer", async ({ request }) => {
    const res = await request.get(`/u/${DEMO_TOKENS.api}?lang=es`, { maxRedirects: 0 });
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toBe("/u/s?lang=es");
    expect(res.headers()["set-cookie"]).toBe(`${UPLOAD_COOKIE}=${DEMO_TOKENS.api}; Path=/u; Max-Age=7200; HttpOnly; SameSite=Lax`);
    expect(await res.text()).toBe("");
  });

  test("dead links: 303 to /u/gone, nothing set, the same every time", async ({ request }) => {
    const answers = new Set<string>();
    for (const token of [DEMO_TOKENS.expired, DEMO_TOKENS.revoked, DEMO_TOKENS.usedUp, "unknownLinkUnknownLinkUnknownLinkUnknownLin", "short"]) {
      const res = await request.get(`/u/${token}`, { maxRedirects: 0 });
      answers.add(`${res.status()} ${res.headers()["location"]} ${res.headers()["set-cookie"]} ${await res.text()}`);
    }
    expect([...answers]).toEqual(["303 /u/gone undefined "]);
  });
});

test.describe("POST /u/upload", () => {
  for (const [what, buffer, mimeType] of [["JPEG", JPEG, "image/jpeg"], ["PNG", PNG, "image/png"], ["HEIC", HEIC, "image/heic"], ["PDF", PDF, "application/pdf"]] as const) {
    test(`a ${what} is received and the answer says nothing else`, async ({ request }) => {
      const res = await upload(request, DEMO_TOKENS.api, buffer, { mimeType });
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toContain("no-store");
      const text = await res.text();
      expect(text).toBe('{"received":true}');
      for (const secret of [DEMO_TOKENS.api, FILE_NAMES.jpeg, MARKERS.wages, MARKERS.name]) expect(text).not.toContain(secret);
    });
  }

  test("415 when the bytes are not an accepted type, whatever the name or label says", async ({ request }) => {
    for (const buffer of [FAKE_JPEG, GIF]) {
      const res = await upload(request, DEMO_TOKENS.api, buffer);
      expect([res.status(), await res.json()]).toEqual([415, { error: "wrong_type" }]);
    }
  });

  test("413 for a file over 20 MB", async ({ request }) => {
    const big = oversize();
    const res = await upload(request, DEMO_TOKENS.api, big, { declared: 20 * 1024 * 1024 });
    expect([res.status(), await res.json()]).toEqual([413, { error: "too_large" }]);
  });

  test("400 for a bad request", async ({ request }) => {
    const mismatch = await upload(request, DEMO_TOKENS.api, JPEG, { declared: JPEG.length + 5 });
    expect([mismatch.status(), await mismatch.json()]).toEqual([400, { error: "bad_request" }]);
    const noMeta = await upload(request, DEMO_TOKENS.api, JPEG, { meta: "{" });
    expect(noMeta.status()).toBe(400);
    const withToken = await upload(request, DEMO_TOKENS.api, JPEG, { meta: JSON.stringify({ token: DEMO_TOKENS.api, fileName: "a.jpg", mimeType: "image/jpeg", bytes: JPEG.length, language: "en" }) });
    expect([withToken.status(), await withToken.json()]).toEqual([400, { error: "bad_request" }]);
    const json = await request.post("/u/upload", { data: { a: 1 }, headers: { "x-forwarded-for": testIp(), cookie: `${UPLOAD_COOKIE}=${DEMO_TOKENS.api}` } });
    expect([json.status(), await json.json()]).toEqual([400, { error: "bad_request" }]);
  });

  test("404 link_gone, the same answer, for no cookie and for expired, revoked, used-up and unknown links", async ({ request }) => {
    const answers = new Set<string>();
    for (const token of [null, DEMO_TOKENS.expired, DEMO_TOKENS.revoked, DEMO_TOKENS.usedUp, "unknownLinkUnknownLinkUnknownLinkUnknownLin", "short"]) {
      const res = await upload(request, token, JPEG);
      answers.add(`${res.status()} ${await res.text()}`);
    }
    expect([...answers]).toEqual(['404 {"error":"link_gone"}']);
  });
});

test.describe("POST /api/upload/new-client", () => {
  const post = (request: APIRequestContext, data: unknown) =>
    request.post("/api/upload/new-client", { data, headers: { "x-forwarded-for": testIp() } });

  test("201 with the upload cookie for a new link, and no token in the body", async ({ request }) => {
    const res = await post(request, { office: "demo", name: "Sam Example", phone: "831-555-0100", email: "sam@example.com", language: "es" });
    expect(res.status()).toBe(201);
    expect(await res.text()).toBe('{"created":true}');
    const token = cookieToken(res.headers()["set-cookie"]);
    // Demo mode: a signed link (lib/upload/demo.ts), still in the shape every token has.
    expect(token).toMatch(/^[A-Za-z0-9_-]{75}$/);
    expect(res.headers()["set-cookie"]).toContain("HttpOnly");
    expect((await upload(request, token, JPEG)).status()).toBe(200);
  });

  test("400 with the fields to fix, and 404 for an unknown office", async ({ request }) => {
    const bad = await post(request, { office: "demo", name: "", phone: "12", email: "x", language: "en" });
    expect([bad.status(), await bad.json()]).toEqual([400, { error: "invalid_fields", fields: ["name", "phone", "email"] }]);
    const extra = await post(request, { office: "demo", name: "A", phone: "8315550100", language: "en", ssn: "1" });
    expect(extra.status()).toBe(400);
    const office = await post(request, { office: "nowhere", name: "A", phone: "8315550100", language: "en" });
    expect([office.status(), await office.json()]).toEqual([404, { error: "office_not_found" }]);
  });
});

test("the upload pages send no referrer", async ({ request }) => {
  const res = await request.get("/u/gone", { maxRedirects: 0 });
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
});
