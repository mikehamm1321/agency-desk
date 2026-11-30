// AD-035: the upload demo works whichever serverless instance answers. Two separate deps (two "instances", each with
// its own store and limiters, nothing shared) run the new-client form, the link visit, the page and the uploads, and
// every step made on one is seen on the other. Then the same over two real `next start` servers. Production paths
// (no demo) keep resolving by hash only and never accept a demo signature.
import { expect, test } from "@playwright/test";
import { DEMO_OFFICE, DEMO_TOKENS, DEMO_WORK_ITEM_ID } from "../../../apps/web/src/lib/upload/demo-data.ts";
import { createDemoUploads, GOT_COOKIE } from "../../../apps/web/src/lib/upload/demo.ts";
import { DemoSigningOff, demoSigner } from "../../../apps/web/src/lib/upload/demo-sign.ts";
import { handleLinkVisit, handleNewClient, handleUpload, visitorView, type UploadDeps } from "../../../apps/web/src/lib/upload/handler.ts";
import { createMemoryStore } from "../../../apps/web/src/lib/upload/memory-store.ts";
import { createMemoryRateLimiter } from "../../../apps/web/src/lib/upload/rate-limit.ts";
import { UploadNotConfigured, createUploadDeps } from "../../../apps/web/src/lib/upload/server.ts";
import { UPLOAD_COOKIE } from "../../../apps/web/src/lib/upload/session.ts";
import { FAKE_JPEG, FILE_NAMES, JPEG, MARKERS, PDF } from "./files.ts";
import { startServer } from "./servers.ts";

const DEMO_ENV = { NODE_ENV: "production", AGENCY_DEMO: "1" };
const instance = (env: Record<string, string | undefined> = DEMO_ENV) => createUploadDeps(env);

const setCookie = (res: Response, name: string) => res.headers.get("set-cookie")?.match(new RegExp(`${name}=([^;]+)`))?.[1] ?? null;

function newClient(deps: UploadDeps, body: object = {}) {
  return handleNewClient(new Request("http://localhost/api/upload/new-client", {
    method: "POST", headers: { "x-forwarded-for": "10.9.0.1" },
    body: JSON.stringify({ office: "demo", name: MARKERS.name, phone: "8315550100", email: "jordan@example.com", language: "es", ...body }),
  }), deps);
}

function upload(deps: UploadDeps, token: string, bytes: Buffer, got?: string | null, mimeType = "image/jpeg") {
  const form = new FormData();
  form.append("meta", JSON.stringify({ fileName: FILE_NAMES.jpeg, mimeType, bytes: bytes.length, language: "en" }));
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mimeType }), "upload");
  const cookie = `${UPLOAD_COOKIE}=${token}${got ? `; ${GOT_COOKIE}=${got}` : ""}`;
  return handleUpload(new Request("http://localhost/u/upload", { method: "POST", body: form, headers: { cookie, "x-forwarded-for": "10.9.0.2" } }), deps);
}

test("a new-client link made on one instance opens, uploads and shows on another", async () => {
  const a = instance();
  const b = instance();
  expect(a.store).not.toBe(b.store);
  const made = await newClient(a);
  expect(made.status).toBe(201);
  const token = setCookie(made, UPLOAD_COOKIE)!;
  expect(token).toMatch(/^[A-Za-z0-9_-]{75}$/);
  // Nothing the visitor typed is in the token.
  const raw = Buffer.from(token, "base64url").toString("latin1");
  for (const typed of [MARKERS.name, "Jordan", "8315550100", "jordan@example.com"]) expect(raw).not.toContain(typed);

  const visit = await handleLinkVisit(new Request(`http://localhost/u/${token}`), token, b);
  expect(visit.status).toBe(303);
  expect(visit.headers.get("location")).toBe("/u/s");
  const view = await visitorView(b, token, null);
  expect(view?.link).toMatchObject({ officeId: DEMO_OFFICE.id, officeName: DEMO_OFFICE.name, language: "es", source: "new_client_form", awaitingConfirmation: true });
  expect(view?.items).toEqual([]);

  const sent = await upload(b, token, JPEG);
  expect(sent.status).toBe(200);
  expect(await sent.text()).toBe('{"received":true}');
  expect(setCookie(sent, GOT_COOKIE)).toBeTruthy();
  // The file was checked and discarded: nothing may read it.
  expect(await b.store.mayRead("discarded")).toBe(false);
});

test("uploads tick the next item still to come, kept in a signed cookie any instance reads", async () => {
  const a = instance();
  const b = instance();
  const token = DEMO_TOKENS.valid;
  const before = (await visitorView(b, token, null))!.items.map((i) => i.received);
  // W-2 received; 1099-NEC, 1099-INT to come; 1098-E not needed; 1098 received; a second W-2 to come
  expect(before).toEqual([true, false, false, false, true, false]);

  const first = await upload(a, token, JPEG);
  const got1 = setCookie(first, GOT_COOKIE)!;
  expect((await visitorView(b, token, got1))!.items.map((i) => i.received)).toEqual([true, true, false, false, true, false]);
  const second = await upload(b, token, PDF, got1, "application/pdf");
  const got2 = setCookie(second, GOT_COOKIE)!;
  expect((await visitorView(a, token, got2))!.items.map((i) => i.received)).toEqual([true, true, true, false, true, false]);
  const third = setCookie(await upload(a, token, JPEG, got2), GOT_COOKIE)!;
  expect((await visitorView(b, token, third))!.items.map((i) => i.received)).toEqual([true, true, true, false, true, true]);
  // Nothing left to tick: a fourth file is still received, the ticks stay.
  const got3 = setCookie(await upload(a, token, JPEG, third), GOT_COOKIE)!;
  expect((await visitorView(b, token, got3))!.items.map((i) => i.received)).toEqual([true, true, true, false, true, true]);
  expect(createDemoUploads(DEMO_ENV).ticks(got3, token).files).toBe(4);

  // The ticks cookie of one link does nothing for another; a tampered one is ignored.
  expect((await visitorView(b, DEMO_TOKENS.api, got2))!.items.map((i) => i.received)).toEqual([true, false, false, false, true, false]);
  const tampered = got2.slice(0, -2) + (got2.endsWith("AA") ? "BB" : "AA");
  expect((await visitorView(b, token, tampered))!.items.map((i) => i.received)).toEqual([true, false, false, false, true, false]);
  expect((await visitorView(b, DEMO_TOKENS.valid, null))!.link.workItemId).toBe(DEMO_WORK_ITEM_ID);
});

test("demo uploads are still fully checked", async () => {
  const d = instance();
  const wrong = await upload(d, DEMO_TOKENS.valid, FAKE_JPEG);
  expect(wrong.status).toBe(415);
  expect(wrong.headers.get("set-cookie")).toBeNull();
  for (const dead of [DEMO_TOKENS.expired, DEMO_TOKENS.revoked, DEMO_TOKENS.usedUp]) {
    expect((await upload(d, dead, JPEG)).status).toBe(404);
    expect(await visitorView(d, dead, null)).toBeNull();
  }
});

test("a tampered, expired or foreign demo link is the same dead link everywhere", async () => {
  const a = instance();
  const b = instance();
  const token = setCookie(await newClient(a), UPLOAD_COOKIE)!;
  const flip = (t: string, at: number) => t.slice(0, at) + (t[at] === "A" ? "B" : "A") + t.slice(at + 1);
  for (const bad of [flip(token, 3), flip(token, 20), flip(token, 74), token.slice(0, -1)]) {
    expect(await visitorView(b, bad, null)).toBeNull();
    const visit = await handleLinkVisit(new Request(`http://localhost/u/${bad}`), bad, b);
    expect(visit.headers.get("location")).toBe("/u/gone");
    expect(visit.headers.get("set-cookie")).toBeNull();
    expect((await upload(b, bad, JPEG)).status).toBe(404);
  }
  // Expired: a link checked after its expiry, on any instance.
  const later = { ...b, now: () => new Date(Date.now() + 31 * 24 * 60 * 60 * 1000) };
  expect((await upload(later, token, JPEG)).status).toBe(404);
  // Another signing secret (another deployment) does not accept it.
  const other = instance({ ...DEMO_ENV, DEMO_SIGNING_SECRET: "another demo deployment" });
  expect(await visitorView(other, token, null)).toBeNull();
  const sameSecret = instance({ ...DEMO_ENV, DEMO_SIGNING_SECRET: "shared" });
  const t2 = setCookie(await newClient(sameSecret), UPLOAD_COOKIE)!;
  expect(await visitorView(instance({ ...DEMO_ENV, DEMO_SIGNING_SECRET: "shared" }), t2, null)).not.toBeNull();
  expect(await visitorView(a, t2, null)).toBeNull();
});

test("production paths are unchanged: no demo signing, links by hash only", async () => {
  expect(() => createUploadDeps({ NODE_ENV: "production" })).toThrow(UploadNotConfigured);
  expect(() => demoSigner({ NODE_ENV: "production" })).toThrow(DemoSigningOff);
  expect(() => demoSigner({ NODE_ENV: "production", AGENCY_DEMO: "true" })).toThrow(DemoSigningOff);
  expect(() => createDemoUploads({ NODE_ENV: "production", AGENCY_DEMO: "0" })).toThrow(DemoSigningOff);

  // A store with the real rules (no deps.demo): a correctly signed demo link is unknown to it.
  const now = new Date();
  const real: UploadDeps = {
    store: createMemoryStore({ seedDemo: true, now: () => now }),
    ipLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
    linkLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
    newClientLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
    now: () => now,
  };
  const signed = setCookie(await newClient(instance()), UPLOAD_COOKIE)!;
  expect(await visitorView(real, signed, null)).toBeNull();
  expect((await upload(real, signed, JPEG)).status).toBe(404);
  // Its own links: random 43-character tokens, stored by hash, no ticks cookie.
  const made = await newClient(real);
  const own = setCookie(made, UPLOAD_COOKIE)!;
  expect(own).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect((real.store as ReturnType<typeof createMemoryStore>).inspect().linkHashes).toHaveLength(7);
  const sent = await upload(real, own, JPEG);
  expect(sent.status).toBe(200);
  expect(sent.headers.get("set-cookie")).toBeNull();
  expect((real.store as ReturnType<typeof createMemoryStore>).inspect().files.size).toBe(1);
});

test.describe("two server processes", () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "no browser needed: run once"));

  test("new-client form on one server, upload page and uploads on the other", async () => {
    test.setTimeout(90_000);
    const [one, two] = await Promise.all([startServer(true), startServer(true)]);
    try {
      const made = await fetch(`${one.url}/api/upload/new-client`, {
        method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.8.0.1" },
        body: JSON.stringify({ office: "demo", name: MARKERS.name, phone: "8315550100", language: "en" }),
      });
      expect(made.status).toBe(201);
      const token = made.headers.get("set-cookie")!.match(new RegExp(`${UPLOAD_COOKIE}=([^;]+)`))![1]!;
      const page = await fetch(`${two.url}/u/s`, { headers: { cookie: `${UPLOAD_COOKIE}=${token}` } });
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain("will confirm your details");
      expect(html).not.toContain(MARKERS.name);

      const send = async (base: string, tok: string, got?: string) => {
        const form = new FormData();
        form.append("meta", JSON.stringify({ fileName: FILE_NAMES.jpeg, mimeType: "image/jpeg", bytes: JPEG.length, language: "en" }));
        form.append("file", new Blob([new Uint8Array(JPEG)], { type: "image/jpeg" }), "upload");
        return fetch(`${base}/u/upload`, { method: "POST", body: form, headers: { "x-forwarded-for": "10.8.0.2", cookie: `${UPLOAD_COOKIE}=${tok}${got ? `; ${GOT_COOKIE}=${got}` : ""}` } });
      };
      const sent = await send(two.url, token);
      expect(sent.status).toBe(200);
      expect(await sent.text()).toBe('{"received":true}');

      // A seeded link: a file sent to one server ticks the item on the other's page.
      const tick = await send(one.url, DEMO_TOKENS.valid);
      const got = tick.headers.get("set-cookie")!.match(new RegExp(`${GOT_COOKIE}=([^;]+)`))![1]!;
      const received = async (cookie: string) => ((await (await fetch(`${two.url}/u/s`, { headers: { cookie } })).text()).match(/data-received="true"/g) ?? []).length;
      expect(await received(`${UPLOAD_COOKIE}=${DEMO_TOKENS.valid}`)).toBe(2);
      expect(await received(`${UPLOAD_COOKIE}=${DEMO_TOKENS.valid}; ${GOT_COOKIE}=${got}`)).toBe(3);
    } finally {
      one.stop();
      two.stop();
    }
  });
});
