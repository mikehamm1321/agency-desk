// The upload's server logic, run in Node by Playwright against a fresh in-memory store (the app has no unit runner).
import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { COPY, formLabel } from "../../../apps/web/src/lib/upload/copy.ts";
import { DEMO_OFFICE, DEMO_TOKENS } from "../../../apps/web/src/lib/upload/demo-data.ts";
import { sniffType } from "../../../apps/web/src/lib/upload/filetype.ts";
import { handleLinkVisit, handleNewClient, handleUpload, type UploadDeps } from "../../../apps/web/src/lib/upload/handler.ts";
import { createMemoryStore, type MemoryUploadStore } from "../../../apps/web/src/lib/upload/memory-store.ts";
import { createMemoryRateLimiter } from "../../../apps/web/src/lib/upload/rate-limit.ts";
import { DAY_MS, linkWorks } from "../../../apps/web/src/lib/upload/store.ts";
import { clientIp } from "../../../apps/web/src/lib/upload/rate-limit.ts";
import { UploadNotConfigured, createUploadDeps, demoAllowed } from "../../../apps/web/src/lib/upload/server.ts";
import { UPLOAD_COOKIE, cookieSecure, sessionCookie, tokenFromCookieHeader } from "../../../apps/web/src/lib/upload/session.ts";
import { hashToken, isTokenShape, newToken, tokenHashOf } from "../../../apps/web/src/lib/upload/token.ts";
import { FAKE_JPEG, FILE_NAMES, GIF, HEIC, JPEG, MARKERS, PDF, PNG, ftyp, oversize } from "./files.ts";

const NOW = new Date("2027-02-01T17:00:00Z");

function deps(store: MemoryUploadStore, limits = { ip: 1000, link: 1000, newClient: 1000 }): UploadDeps {
  return {
    store,
    ipLimiter: createMemoryRateLimiter({ limit: limits.ip, windowMs: 60_000 }, () => NOW.getTime()),
    linkLimiter: createMemoryRateLimiter({ limit: limits.link, windowMs: 60_000 }, () => NOW.getTime()),
    newClientLimiter: createMemoryRateLimiter({ limit: limits.newClient, windowMs: 60_000 }, () => NOW.getTime()),
    now: () => NOW,
  };
}

const freshStore = () => createMemoryStore({ seedDemo: true, now: () => NOW });

function uploadRequest(token: string | null, bytes: Buffer, opts: { mimeType?: string; fileName?: string; declared?: number; ip?: string; extraMeta?: object } = {}) {
  const form = new FormData();
  form.append("meta", JSON.stringify({
    fileName: opts.fileName ?? FILE_NAMES.jpeg, mimeType: opts.mimeType ?? "image/jpeg", bytes: opts.declared ?? bytes.length, language: "en", ...opts.extraMeta,
  }));
  form.append("file", new Blob([new Uint8Array(bytes)], { type: opts.mimeType ?? "image/jpeg" }), "upload");
  const headers: Record<string, string> = { "x-forwarded-for": opts.ip ?? "10.0.0.1" };
  if (token !== null) headers.cookie = `other=1; ${UPLOAD_COOKIE}=${token}`;
  return new Request("http://localhost/u/upload", { method: "POST", body: form, headers });
}

/** The upload cookie's token from a response's Set-Cookie, or null. */
const cookieToken = (res: Response) => res.headers.get("set-cookie")?.match(new RegExp(`${UPLOAD_COOKIE}=([^;]+)`))?.[1] ?? null;

/** Captures everything written to the console while fn runs. */
async function consoleDuring(fn: () => Promise<void>): Promise<string> {
  const out: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const saved = methods.map((m) => console[m]);
  for (const m of methods) console[m] = (...args: unknown[]) => { out.push(args.map(String).join(" ")); };
  try { await fn(); } finally { methods.forEach((m, i) => { console[m] = saved[i]!; }); }
  return out.join("\n");
}

test("tokens are 32 random bytes in base64url, hashed with SHA-256 to hex", () => {
  const a = newToken();
  expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(newToken()).not.toBe(a);
  expect(Buffer.from(a, "base64url")).toHaveLength(32);
  expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  expect(hashToken(a)).toBe(createHash("sha256").update(a).digest("hex"));
  for (const bad of ["", "short", "a".repeat(31), "a".repeat(129), "has space".padEnd(40, "x"), "../../etc/passwd/xxxxxxxxxxxxxxxxxxxxxxxxx", null, 42]) {
    expect(isTokenShape(bad)).toBe(false);
    expect(tokenHashOf(bad)).toBeNull();
  }
});

test("the store holds token hashes only, never a token", () => {
  const s = freshStore();
  const { linkHashes } = s.inspect();
  expect(linkHashes.length).toBeGreaterThan(0);
  for (const h of linkHashes) expect(h).toMatch(/^[0-9a-f]{64}$/);
  const dump = JSON.stringify(s.inspect().uploads) + linkHashes.join();
  for (const t of Object.values(DEMO_TOKENS)) expect(dump).not.toContain(t);
});

test("file types come from the bytes, not the name or the declared type", () => {
  expect(sniffType(JPEG)).toBe("image/jpeg");
  expect(sniffType(PNG)).toBe("image/png");
  expect(sniffType(PDF)).toBe("application/pdf");
  expect(sniffType(HEIC)).toBe("image/heic");
  expect(sniffType(ftyp("mif1", ["heic"]))).toBe("image/heic");
  expect(sniffType(ftyp("mif1", ["avif"]))).toBeNull(); // AVIF, not HEIC
  expect(sniffType(ftyp("isom", ["mp41"]))).toBeNull(); // a video
  expect(sniffType(FAKE_JPEG)).toBeNull();
  expect(sniffType(GIF)).toBeNull();
  expect(sniffType(new Uint8Array(0))).toBeNull();
  expect(sniffType(new Uint8Array([0xff, 0xd8]))).toBeNull();
});

test("every way a link stops working gets the same answer", async () => {
  const s = freshStore();
  const base = { createdAt: new Date(NOW.getTime() - DAY_MS), expiresAt: new Date(NOW.getTime() + DAY_MS), revoked: false, uses: 0, maxUses: 5 };
  expect(linkWorks(base, NOW)).toBe(true);
  expect(linkWorks({ ...base, expiresAt: NOW }, NOW)).toBe(false);
  expect(linkWorks({ ...base, revoked: true }, NOW)).toBe(false);
  expect(linkWorks({ ...base, uses: 5 }, NOW)).toBe(false);
  expect(linkWorks({ ...base, expiresAt: new Date(base.createdAt.getTime() + 121 * DAY_MS) }, NOW)).toBe(false);

  expect(await s.resolveLink(hashToken(DEMO_TOKENS.valid))).toMatchObject({ officeId: DEMO_OFFICE.id, officeName: DEMO_OFFICE.name, officePhone: "(555) 010-0100", source: "client_link", awaitingConfirmation: false });
  for (const t of [DEMO_TOKENS.expired, DEMO_TOKENS.revoked, DEMO_TOKENS.usedUp, newToken()]) {
    expect(await s.resolveLink(hashToken(t))).toBeNull();
  }

  const answers = new Set<string>();
  for (const t of [DEMO_TOKENS.expired, DEMO_TOKENS.revoked, DEMO_TOKENS.usedUp, newToken(), "x".repeat(10), "", null]) {
    const res = await handleUpload(uploadRequest(t, JPEG), deps(s));
    answers.add(`${res.status} ${await res.text()}`);
  }
  expect([...answers]).toEqual(['404 {"error":"link_gone"}']);
});

test("a good file is written under the office id with a 7-day expiry, and only { received: true } comes back", async () => {
  const s = freshStore();
  const link = (await s.resolveLink(hashToken(DEMO_TOKENS.valid)))!;
  const before = s.inspect().uses[link.linkId]!;
  for (const [bytes, type] of [[JPEG, "image/jpeg"], [PNG, "image/png"], [HEIC, "image/heic"], [PDF, "application/pdf"]] as const) {
    const res = await handleUpload(uploadRequest(DEMO_TOKENS.valid, bytes, { mimeType: type }), deps(s));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ received: true });
  }
  const { uploads, files, uses } = s.inspect();
  expect(uploads.map((u) => u.mimeType)).toEqual(["image/jpeg", "image/png", "image/heic", "application/pdf"]);
  expect(uses[link.linkId]).toBe(before + 4);
  for (const u of uploads) {
    expect(u.path.startsWith(`${DEMO_OFFICE.id}/`)).toBe(true);
    expect(u.path).not.toContain("Jordan");
    expect(u.written).toBe(true);
    expect(u.expiresAt.getTime()).toBe(NOW.getTime() + 7 * DAY_MS);
    expect(files.get(u.path)!.expiresAt.getTime()).toBe(NOW.getTime() + 7 * DAY_MS);
  }
  expect(Buffer.from(files.get(uploads[0]!.path)!.bytes).equals(JPEG)).toBe(true);
  // The declared type does not decide: a PDF labelled as a photo is stored as a PDF.
  await handleUpload(uploadRequest(DEMO_TOKENS.valid, PDF, { mimeType: "image/jpeg" }), deps(s));
  expect(s.inspect().uploads.at(-1)!.mimeType).toBe("application/pdf");
  // Expired files go.
  expect(s.purgeExpired(new Date(NOW.getTime() + 7 * DAY_MS))).toHaveLength(5);
  expect(s.inspect().files.size).toBe(0);
});

test("wrong types, oversize files and bad requests are refused and nothing is stored", async () => {
  const s = freshStore();
  const d = deps(s);
  const status = async (r: Request) => { const res = await handleUpload(r, d); return [res.status, (await res.json()).error]; };
  expect(await status(uploadRequest(DEMO_TOKENS.valid, FAKE_JPEG))).toEqual([415, "wrong_type"]);
  expect(await status(uploadRequest(DEMO_TOKENS.valid, GIF))).toEqual([415, "wrong_type"]);
  expect(await status(uploadRequest(DEMO_TOKENS.valid, oversize()))).toEqual([413, "too_large"]);
  expect(await status(uploadRequest(DEMO_TOKENS.valid, JPEG, { declared: JPEG.length + 1 }))).toEqual([400, "bad_request"]);
  expect(await status(uploadRequest(DEMO_TOKENS.valid, JPEG, { mimeType: "image/gif" }))).toEqual([400, "bad_request"]);
  // The token comes from the cookie only: a meta carrying one is refused, even the right one.
  expect(await status(uploadRequest(DEMO_TOKENS.valid, JPEG, { extraMeta: { token: DEMO_TOKENS.valid } }))).toEqual([400, "bad_request"]);
  expect(await status(new Request("http://localhost/api/upload", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }))).toEqual([400, "bad_request"]);
  const big = new Request("http://localhost/api/upload", { method: "POST", body: "x", headers: { "content-type": "multipart/form-data; boundary=x", "content-length": String(30 * 1024 * 1024) } });
  expect(await status(big)).toEqual([413, "too_large"]);
  expect(s.inspect().uploads).toHaveLength(0);
  expect(s.inspect().files.size).toBe(0);
});

test("per-IP and per-link rate limits", async () => {
  const s = freshStore();
  const d = deps(s, { ip: 3, link: 1000, newClient: 1 });
  for (let i = 0; i < 3; i++) expect((await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG, { ip: "10.1.1.1" }), d)).status).toBe(200);
  const limited = await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG, { ip: "10.1.1.1" }), d);
  expect([limited.status, await limited.json()]).toEqual([429, { error: "rate_limited" }]);
  expect((await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG, { ip: "10.1.1.2" }), d)).status).toBe(200);

  const d2 = deps(freshStore(), { ip: 1000, link: 2, newClient: 1 });
  expect((await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG, { ip: "10.2.0.1" }), d2)).status).toBe(200);
  expect((await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG, { ip: "10.2.0.2" }), d2)).status).toBe(200);
  expect((await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG, { ip: "10.2.0.3" }), d2)).status).toBe(429);
  expect((await handleUpload(uploadRequest(DEMO_TOKENS.api, JPEG, { ip: "10.2.0.3" }), d2)).status).toBe(200);
});

test("a link's last use is claimed once; after that it no longer works", async () => {
  const s = freshStore();
  const token = newToken();
  s.addLink({ tokenHash: hashToken(token), maxUses: 1 });
  expect((await handleUpload(uploadRequest(token, JPEG), deps(s))).status).toBe(200);
  expect((await handleUpload(uploadRequest(token, JPEG), deps(s))).status).toBe(404);
});

test("THE NEW-CLIENT RULE: nothing sent through a new-client link is read until the office confirms", async () => {
  const s = freshStore();
  const d = deps(s);
  const create = (body: unknown, ip = "10.3.0.1") => handleNewClient(new Request("http://localhost/api/upload/new-client", {
    method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": ip },
  }), d);

  const res = await create({ office: "demo", name: "Sam Example", phone: "(831) 555-0100", email: "", language: "es" });
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ created: true });
  const token = cookieToken(res)!;
  expect(isTokenShape(token)).toBe(true);
  expect(res.headers.get("set-cookie")).toContain("HttpOnly");
  const link = (await s.resolveLink(hashToken(token)))!;
  expect(link).toMatchObject({ source: "new_client_form", awaitingConfirmation: true, language: "es", officeId: DEMO_OFFICE.id });
  expect(await s.checklist(link.workItemId)).toEqual([]);

  expect((await handleUpload(uploadRequest(token, JPEG), d)).status).toBe(200);
  const held = s.inspect().uploads.at(-1)!;
  expect(held.source).toBe("new_client_form");
  expect(await s.mayRead(held.id, NOW)).toBe(false);

  const [request] = s.inspect().requests;
  await s.confirmNewClient(request!.id);
  expect(await s.mayRead(held.id, NOW)).toBe(true);
  expect((await s.resolveLink(hashToken(token)))!.awaitingConfirmation).toBe(false);
  // Still gone once it expires.
  expect(await s.mayRead(held.id, new Date(NOW.getTime() + 7 * DAY_MS))).toBe(false);

  // A season link's files are readable at once; an unknown id never is.
  await handleUpload(uploadRequest(DEMO_TOKENS.valid, PDF, { mimeType: "application/pdf" }), d);
  expect(await s.mayRead(s.inspect().uploads.at(-1)!.id, NOW)).toBe(true);
  expect(await s.mayRead("nope", NOW)).toBe(false);
});

test("new-client requests are checked field by field and rate limited per IP", async () => {
  const s = freshStore();
  const d = deps(s, { ip: 1000, link: 1000, newClient: 2 });
  const post = (body: unknown, ip: string) => handleNewClient(new Request("http://localhost/api/upload/new-client", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": ip },
  }), d);
  const bad = await post({ office: "demo", name: " ", phone: "555", email: "nope", language: "en" }, "10.4.0.1");
  expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_fields", fields: ["name", "phone", "email"] }]);
  expect((await post("not json", "10.4.0.2")).status).toBe(400);
  expect((await post({ office: "nowhere", name: "A", phone: "8315550100", language: "en" }, "10.4.0.3")).status).toBe(404);
  const ok = { office: "demo", name: "A Person", phone: "8315550100", language: "en" };
  expect((await post(ok, "10.4.0.9")).status).toBe(201);
  expect((await post(ok, "10.4.0.9")).status).toBe(201);
  expect((await post(ok, "10.4.0.9")).status).toBe(429);
});

test("nothing is written to the console: no token, hash, file name or file content", async () => {
  const s = freshStore();
  const d = deps(s, { ip: 1000, link: 1000, newClient: 1000 });
  const out = await consoleDuring(async () => {
    await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG), d);
    await handleUpload(uploadRequest(DEMO_TOKENS.valid, FAKE_JPEG), d);
    await handleUpload(uploadRequest(DEMO_TOKENS.expired, JPEG), d);
    await handleUpload(uploadRequest(DEMO_TOKENS.valid, oversize()), d);
    const broken = { ...s, putFile: async () => { throw new Error(`disk full at ${MARKERS.name}`); } };
    await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG), { ...d, store: broken });
    await handleNewClient(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ office: "demo", name: MARKERS.name, phone: "8315550100", language: "en" }) }), d);
  });
  expect(out).toBe("");
});

test("a failed write leaves no reservation behind", async () => {
  const s = freshStore();
  const broken = { ...s, putFile: async () => { throw new Error("disk full"); } };
  const res = await handleUpload(uploadRequest(DEMO_TOKENS.valid, JPEG), { ...deps(s), store: broken });
  expect([res.status, await res.json()]).toEqual([500, { error: "server_error" }]);
  expect(s.inspect().uploads).toHaveLength(0);
});

test("copy covers both languages with the same keys, no em dashes, one name for the agency, and a next step on every error", () => {
  expect(Object.keys(COPY.es).sort()).toEqual(Object.keys(COPY.en).sort());
  expect(Object.keys(COPY.es.errors).sort()).toEqual(Object.keys(COPY.en.errors).sort());
  for (const lang of ["en", "es"] as const) {
    const c = COPY[lang];
    const errors = Object.values(c.errors).map((e) => e("X"));
    const all = JSON.stringify(c) + c.privacy("X") + c.pending("X") + c.newP("X") + c.fileLabel(1, true) + c.fileLabel(2, false) + errors.join(" ");
    expect(all).not.toContain("—");
    expect(all).not.toContain("–");
    // "the agency" / "la agencia" (or its name), never "your office", "tax office" or "oficina".
    expect(all).not.toMatch(/your office|tax office|the office|oficina/i);
    // Every error says what to do next.
    for (const e of errors) expect(e, e).toMatch(lang === "es" ? /Pídale|Envíe|Pruebe|intente de nuevo|Intente de nuevo|llame/ : /Ask|Send|Try|try again/);
  }
  // A dead link: the page cannot know the agency, so it says "the agency"; the new-client form names it.
  expect(COPY.en.goneH).toBe("This link no longer works");
  expect(COPY.en.goneP).toBe("Ask the agency that sent it for a new link.");
  expect(COPY.es.goneP).toBe("Pida un enlace nuevo a la agencia que se lo mandó.");
  expect(COPY.en.errors.link_gone("Sample Tax Office")).toBe("This link no longer works. Ask Sample Tax Office for a new one.");
  expect(COPY.es.errors.link_gone("Sample Tax Office")).toBe("Este enlace ya no funciona. Pídale uno nuevo a Sample Tax Office.");
  expect(COPY.en.errors.server_error("Sample Tax Office")).toContain("If it keeps happening, call Sample Tax Office.");
  expect(COPY.es.errors.network("Sample Tax Office")).toContain("Si sigue pasando, llame a Sample Tax Office.");
  // With the agency's phone, every "call" or "ask" next step gives the number too.
  const PHONE = "(555) 010-0100";
  expect(COPY.en.errors.link_gone("Sample Tax Office", PHONE)).toBe("This link no longer works. Ask Sample Tax Office at (555) 010-0100 for a new one.");
  expect(COPY.es.errors.link_gone("Sample Tax Office", PHONE)).toBe("Este enlace ya no funciona. Pídale uno nuevo a Sample Tax Office al (555) 010-0100.");
  for (const code of ["bad_request", "server_error", "network"] as const) {
    expect(COPY.en.errors[code]("Sample Tax Office", PHONE)).toContain("If it keeps happening, call Sample Tax Office at (555) 010-0100.");
    expect(COPY.es.errors[code]("Sample Tax Office", PHONE)).toContain("Si sigue pasando, llame a Sample Tax Office al (555) 010-0100.");
    expect(COPY.en.errors[code]("Sample Tax Office", null)).toContain("If it keeps happening, call Sample Tax Office.");
    expect(COPY.es.errors[code]("Sample Tax Office", null)).toContain("Si sigue pasando, llame a Sample Tax Office.");
  }
  for (const lang of ["en", "es"] as const) {
    for (const e of Object.values(COPY[lang].errors)) expect(e("X", PHONE)).not.toMatch(/[—–]/);
  }
  // Nothing promises that no more is needed.
  expect(COPY.en.doneNote).toContain("The agency will tell you if it needs anything else.");
  expect(COPY.es.doneNote).toContain("La agencia le avisará si necesita algo más.");
});

test("form codes get a plain label in each language; the code itself is kept", () => {
  expect(formLabel("W-2", "en")).toBe("wages from your employer");
  expect(formLabel("w2", "es")).toBe("sueldos de su empleador");
  expect(formLabel("1099-NEC", "en")).toBe("pay for contract work");
  expect(formLabel("1099 nec", "es")).toBe("pago por trabajo independiente");
  expect(formLabel("1099-INT", "es")).toBe("intereses del banco");
  expect(formLabel("1098", "es")).toBe("intereses de la hipoteca");
  expect(formLabel("1098-T", "en")).toBe("college tuition");
  expect(formLabel("Letter from the county", "en")).toBeNull();
});

test("visiting a working link sets the upload cookie and redirects to /u/s; a dead one redirects to /u/gone and sets nothing", async () => {
  const s = freshStore();
  const visit = (token: string, url = `http://localhost/u/${token}`) => handleLinkVisit(new Request(url), token, deps(s));

  const ok = await visit(DEMO_TOKENS.valid, `http://localhost/u/${DEMO_TOKENS.valid}?lang=es`);
  expect(ok.status).toBe(303);
  expect(ok.headers.get("location")).toBe("/u/s?lang=es");
  expect(ok.headers.get("cache-control")).toBe("no-store");
  expect(ok.headers.get("set-cookie")).toBe(`${UPLOAD_COOKIE}=${DEMO_TOKENS.valid}; Path=/u; Max-Age=7200; HttpOnly; SameSite=Lax`);
  expect(await ok.text()).toBe("");

  const https = await visit(DEMO_TOKENS.valid, `https://upload.example.com/u/${DEMO_TOKENS.valid}?lang=fr`);
  expect(https.headers.get("location")).toBe("/u/s");
  expect(https.headers.get("set-cookie")).toMatch(/; Secure$/);
  expect(cookieSecure("http://192.168.1.5/u/x")).toBe(true);
  expect(cookieSecure("http://127.0.0.1:3100/u/x")).toBe(false);

  const answers = new Set<string>();
  for (const t of [DEMO_TOKENS.expired, DEMO_TOKENS.revoked, DEMO_TOKENS.usedUp, newToken(), "short"]) {
    const res = await visit(t);
    answers.add(`${res.status} ${res.headers.get("location")} ${res.headers.get("set-cookie")} ${await res.text()}`);
  }
  expect([...answers]).toEqual(["303 /u/gone null "]);
  // No store configured: the same as a dead link.
  const none = await handleLinkVisit(new Request(`http://localhost/u/${DEMO_TOKENS.valid}`), DEMO_TOKENS.valid, null);
  expect([none.status, none.headers.get("location"), none.headers.get("set-cookie")]).toEqual([303, "/u/gone", null]);
});

test("the upload cookie is read by name only", () => {
  expect(tokenFromCookieHeader(`a=1; ${UPLOAD_COOKIE}=abc; b=2`)).toBe("abc");
  expect(tokenFromCookieHeader(`x${UPLOAD_COOKIE}=abc`)).toBeNull();
  expect(tokenFromCookieHeader(`${UPLOAD_COOKIE}=`)).toBeNull();
  expect(tokenFromCookieHeader(null)).toBeNull();
  expect(sessionCookie("t", "http://localhost:3100/")).not.toContain("Secure");
});

test("the demo store runs only off production or with AGENCY_DEMO=1", () => {
  expect(demoAllowed({ NODE_ENV: "production" })).toBe(false);
  expect(demoAllowed({ NODE_ENV: "production", AGENCY_DEMO: "true" })).toBe(false);
  expect(demoAllowed({ NODE_ENV: "production", AGENCY_DEMO: "1" })).toBe(true);
  expect(demoAllowed({ NODE_ENV: "development" })).toBe(true);
  expect(demoAllowed({ NODE_ENV: "test" })).toBe(true);
  expect(() => createUploadDeps({ NODE_ENV: "production" })).toThrow(UploadNotConfigured);
  expect(createUploadDeps({ NODE_ENV: "production", AGENCY_DEMO: "1" }).store).toBeTruthy();
});

test("client IP: x-vercel-forwarded-for, then the first x-forwarded-for, then x-real-ip", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  expect(clientIp(h({ "x-vercel-forwarded-for": "1.1.1.1", "x-forwarded-for": "2.2.2.2, 3.3.3.3", "x-real-ip": "4.4.4.4" }))).toBe("1.1.1.1");
  expect(clientIp(h({ "x-forwarded-for": " 2.2.2.2 , 3.3.3.3", "x-real-ip": "4.4.4.4" }))).toBe("2.2.2.2");
  expect(clientIp(h({ "x-real-ip": "4.4.4.4" }))).toBe("4.4.4.4");
  expect(clientIp(h({ "x-forwarded-for": "x".repeat(65), "x-real-ip": "4.4.4.4" }))).toBe("4.4.4.4");
  expect(clientIp(h({}))).toBe("unknown");
});
