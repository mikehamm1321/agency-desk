// AD-031: the quote intake's server logic, run in Node by Playwright (the app has no unit runner). Turnstile and
// Resend are reached only through mocked fetch: nothing here touches the network. The Postgres part runs on the
// local PostgreSQL 16 (packages/db/test/pg.ts) and skips when it is not running.
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { QuoteIntake } from "../../../packages/core/src/contracts/quote.ts";
import { DEFAULT_RATE_SETTINGS, estimateQuote } from "../../../packages/core/src/quote/index.ts";
import { connect, disconnect } from "../../../packages/db/src/client.ts";
import { createTestDb, pgAvailable, tid, type TestDb } from "../../../packages/db/test/pg.ts";
import { signHs256, staffPayload } from "../../../packages/db/test/tokens.ts";
import { sealPayload } from "../../../packages/db/src/transit.ts";
import { refExternalId } from "../../../packages/db/src/intake.ts";
import { answerLines, quoteEmail } from "../../../apps/web/src/lib/intake/email.ts";
import { handleIntakeOptions, handleQuoteIntake, INTAKE_LIMITS, type IntakeDeps } from "../../../apps/web/src/lib/intake/handler.ts";
import { createMemoryMailer, createResendMailer, MailFailed } from "../../../apps/web/src/lib/intake/mailer.ts";
import { createPgIntakeStore } from "../../../apps/web/src/lib/intake/pg-store.ts";
import { createIntakeRuntime, demoOffice, IntakeNotConfigured } from "../../../apps/web/src/lib/intake/server.ts";
import { createMemoryIntakeStore, DEMO_OFFICE_ID, type IntakeOffice } from "../../../apps/web/src/lib/intake/store.ts";
import {
  createTurnstileVerifier, demoTurnstileVerifier, SITEVERIFY_URL, TURNSTILE_DUMMY_TOKEN, TURNSTILE_TEST_SECRETS, verifyTurnstile,
} from "../../../apps/web/src/lib/intake/turnstile.ts";
import { createMemoryRateLimiter } from "../../../apps/web/src/lib/upload/rate-limit.ts";
import { stubRequestCount, submitIntake, turnstileTokenStub } from "../../../apps/web/src/lib/quote/submit.ts";

const APP = "https://desk.sample.example";
const AGENCY_SITE = "https://agency.sample.example";
const NAME = "Zelda Intakemarker";
const PHONE = "8315550142";

// ---- helpers ------------------------------------------------------------------------------------------------

/** A fake siteverify that answers like Cloudflare does for its test secrets, and records what it was sent. */
function fakeSiteverify() {
  const calls: { url: string; form: URLSearchParams }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const form = new URLSearchParams(String(init?.body ?? ""));
    calls.push({ url: String(url), form });
    const secret = form.get("secret");
    const body = secret === TURNSTILE_TEST_SECRETS.pass ? { success: true, "error-codes": [] }
      : secret === TURNSTILE_TEST_SECRETS.spent ? { success: false, "error-codes": ["timeout-or-duplicate"] }
        : { success: false, "error-codes": ["invalid-input-response"] };
    return Response.json(body);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

/** Everything written to the console while fn runs. */
async function consoleDuring(fn: () => Promise<void>): Promise<string> {
  const out: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const saved = methods.map((m) => console[m]);
  for (const m of methods) console[m] = (...args: unknown[]) => { out.push(args.map(String).join(" ")); };
  try { await fn(); } finally { methods.forEach((m, i) => { console[m] = saved[i]!; }); }
  return out.join("\n");
}

const intakeFor = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  requestId: randomUUID(), office: "demo", answers: { line: "auto", zip: "95076", cars: 2, age: "25", record: "clean", cov: "full", miles: "mid" },
  chosenCarrier: "Carrier B", contact: { name: NAME, phone: PHONE, best: "pm" }, language: "es", source: "website",
  turnstileToken: "token-from-widget", ...over,
});

function post(body: unknown, opts: { origin?: string | null; ip?: string; type?: string; raw?: string; auth?: string; host?: string } = {}) {
  const headers: Record<string, string> = { "content-type": opts.type ?? "application/json", host: opts.host ?? "desk.sample.example", "x-forwarded-for": opts.ip ?? "10.1.0.1" };
  if (opts.origin !== null) headers.origin = opts.origin ?? APP;
  if (opts.auth) headers.authorization = opts.auth;
  return new Request(`${APP}/api/intake/quote`, { method: "POST", headers, body: opts.raw ?? JSON.stringify(body) });
}

const OFFICES: IntakeOffice[] = [
  { ...demoOffice(), websites: [AGENCY_SITE] },
  { id: "00000000-0000-4000-8000-0000000000aa", slug: "no-mailbox", name: "No Mailbox", websites: [], intakeEmail: null },
  { id: "00000000-0000-4000-8000-0000000000bb", slug: "other-office", name: "Other Office", websites: [], intakeEmail: "quotes@other.example" },
];

function memoryDeps(over: Partial<IntakeDeps> = {}) {
  const store = createMemoryIntakeStore({ offices: OFFICES, seal: sealPayload });
  const mailer = createMemoryMailer();
  const sv = fakeSiteverify();
  const deps: IntakeDeps = {
    store, mailer,
    verifyTurnstile: createTurnstileVerifier(TURNSTILE_TEST_SECRETS.pass, sv.fetchImpl),
    ipLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
    officeLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
    rates: () => DEFAULT_RATE_SETTINGS,
    ...over,
  };
  return { deps, store, mailer, siteverify: sv };
}

const read = async (res: Response) => ({ status: res.status, json: await res.json().catch(() => null) as Record<string, unknown> | null, headers: res.headers });

// ---- Turnstile ----------------------------------------------------------------------------------------------

test("verifyTurnstile posts the token to siteverify and believes only success: true", async () => {
  const sv = fakeSiteverify();
  expect(await verifyTurnstile("tok-1", "203.0.113.9", { secret: TURNSTILE_TEST_SECRETS.pass, fetch: sv.fetchImpl, idempotencyKey: "req-1" })).toBe(true);
  expect(sv.calls).toHaveLength(1);
  expect(sv.calls[0]!.url).toBe(SITEVERIFY_URL);
  expect(Object.fromEntries(sv.calls[0]!.form)).toEqual({
    secret: TURNSTILE_TEST_SECRETS.pass, response: "tok-1", remoteip: "203.0.113.9", idempotency_key: "req-1",
  });
  expect(await verifyTurnstile("tok-1", null, { secret: TURNSTILE_TEST_SECRETS.fail, fetch: sv.fetchImpl })).toBe(false);
  expect(await verifyTurnstile("tok-1", null, { secret: TURNSTILE_TEST_SECRETS.spent, fetch: sv.fetchImpl })).toBe(false);
  expect(sv.calls[1]!.form.has("remoteip")).toBe(false);
  // Empty or huge tokens and a missing secret never reach siteverify.
  const before = sv.calls.length;
  expect(await verifyTurnstile("", null, { secret: TURNSTILE_TEST_SECRETS.pass, fetch: sv.fetchImpl })).toBe(false);
  expect(await verifyTurnstile("x".repeat(2049), null, { secret: TURNSTILE_TEST_SECRETS.pass, fetch: sv.fetchImpl })).toBe(false);
  expect(await verifyTurnstile("tok", null, { secret: "", fetch: sv.fetchImpl })).toBe(false);
  expect(sv.calls.length).toBe(before);
  // Unreachable, not 200, or not JSON: refused.
  const throwing = (async () => { throw new TypeError("network down"); }) as typeof fetch;
  const status500 = (async () => new Response("oops", { status: 500 })) as typeof fetch;
  const notJson = (async () => new Response("<html>", { status: 200 })) as typeof fetch;
  const truthy = (async () => Response.json({ success: "yes" })) as typeof fetch;
  for (const f of [throwing, status500, notJson, truthy]) {
    expect(await verifyTurnstile("tok", null, { secret: TURNSTILE_TEST_SECRETS.pass, fetch: f })).toBe(false);
  }
});

test("the demo verifier accepts only the token Cloudflare's test site keys produce", async () => {
  expect(await demoTurnstileVerifier(TURNSTILE_DUMMY_TOKEN, null, "r")).toBe(true);
  for (const t of ["", "token", "XXXX.DUMMY.TOKEN.XXXY", turnstileTokenStub()]) expect(await demoTurnstileVerifier(t, null, "r")).toBe(false);
});

// ---- Mailers and the email ------------------------------------------------------------------------------------

test("the Resend mailer sends one message with an idempotency key, and fails without detail", async () => {
  const saved = globalThis.fetch;
  const seen: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  let answer: () => Response = () => Response.json({ id: "4c1d5f2e-0a6b-4c3d-9e8f-7a6b5c4d3e2f" });
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    return answer();
  }) as typeof fetch;
  try {
    const mailer = createResendMailer({ apiKey: "re_test_key_not_real", from: "Agency Desk <intake@desk.sample.example>" });
    const msg = { to: "quotes@agency.sample.example", subject: "Quote request: Auto, Test", text: "body", replyTo: "client@sample.example", idempotencyKey: "quote-request/abc" };
    expect(await mailer.send(msg)).toEqual({ id: "4c1d5f2e-0a6b-4c3d-9e8f-7a6b5c4d3e2f" });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe("https://api.resend.com/emails");
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer re_test_key_not_real");
    expect(seen[0]!.headers.get("idempotency-key")).toBe("quote-request/abc");
    expect(seen[0]!.body).toMatchObject({ from: "Agency Desk <intake@desk.sample.example>", to: "quotes@agency.sample.example", subject: msg.subject, text: "body" });
    expect(JSON.stringify(seen[0]!.body)).toContain("client@sample.example");

    for (const bad of [
      () => Response.json({ name: "validation_error", message: "Invalid `to` field: quotes@agency.sample.example", statusCode: 422 }, { status: 422 }),
      () => new Response("gateway", { status: 502 }),
      () => Response.json({}),
      () => { throw new TypeError("network down"); },
    ]) {
      answer = bad;
      const err = await mailer.send(msg).catch((e: unknown) => e as Error);
      expect(err).toBeInstanceOf(MailFailed);
      expect((err as Error).message).toBe("mail not sent");
    }
    expect(() => createResendMailer({ apiKey: "", from: "x@y.example" })).toThrow(MailFailed);
  } finally {
    globalThis.fetch = saved;
  }
});

test("the memory mailer keeps messages, honours the idempotency key and can be made to fail", async () => {
  const m = createMemoryMailer();
  const msg = { to: "a@b.example", subject: "s", text: "t", idempotencyKey: "k1" };
  const a = await m.send(msg);
  expect(await m.send(msg)).toEqual(a);
  expect(m.sent).toHaveLength(1);
  m.failNext();
  await expect(m.send({ ...msg, idempotencyKey: "k2" })).rejects.toBeInstanceOf(MailFailed);
  expect((await m.send({ ...msg, idempotencyKey: "k2" })).id).not.toBe(a.id);
});

test("the office email: English, the client's language noted, the server's ballparks, the request id", () => {
  const intake = intakeFor({ notes: "Call after 5\nBcc: someone@else.example", contact: { name: NAME, phone: PHONE, best: "text", email: "zelda@sample.example" } }) as unknown as QuoteIntake;
  const est = estimateQuote(intake.answers, DEFAULT_RATE_SETTINGS).carriers.map((c) => ({ carrier: c.carrier, cents: c.cents, period: c.period }));
  const m = quoteEmail({ to: "quotes@agency.sample.example", officeName: "Sample Agency", intake, estimates: est });
  expect(m.to).toBe("quotes@agency.sample.example");
  expect(m.subject).toBe(`Quote request: Auto, ${NAME} (Spanish)`);
  expect(m.replyTo).toBe("zelda@sample.example");
  expect(m.idempotencyKey).toBe(`quote-request/${intake.requestId}`);
  expect(m.text).toContain("New quote request from the website calculator for Sample Agency.");
  expect(m.text).toContain(`Name: ${NAME}`);
  expect(m.text).toContain("Phone: (831) 555-0142");
  expect(m.text).toContain("Best time: Text me");
  expect(m.text).toContain("Language: Spanish. Call back in Spanish.");
  expect(m.text).toContain("Line: Auto");
  expect(m.text).toContain("  Vehicles: 2");
  expect(m.text).toContain("  Coverage: Full coverage");
  expect(m.text).toContain("  ZIP: 95076");
  expect(m.text).toContain("Ballpark estimates");
  expect(m.text).toContain("not a quote or an offer");
  for (const e of est) {
    const dollars = `$${Math.floor(e.cents / 100).toLocaleString("en-US")}.${String(e.cents % 100).padStart(2, "0")}`;
    expect(m.text).toContain(`  ${e.carrier}: ${dollars} a month${e.carrier === "Carrier B" ? " (their pick)" : ""}`);
  }
  expect(m.text).toContain(`Request id: ${intake.requestId}`);
  // Typed text cannot start a line of its own.
  expect(m.text).toContain("Notes from the client: Call after 5 Bcc: someone@else.example");
  expect(m.text.split("\n").some((l) => l.startsWith("Bcc:"))).toBe(false);
  expect(m.text + m.subject).not.toMatch(/—/);
  expect(answerLines({ line: "event", zip: "95076", guests: "b", days: 2, alc: "yes" }))
    .toEqual(["ZIP: 95076", "Guests: 100 to 250", "Days: 2", "Alcohol served?: Yes"]);
});

// ---- The route, on the memory store -------------------------------------------------------------------------

test("a website request: one work item, one email with the server's estimates, the sealed copy deleted", async () => {
  const { deps, store, mailer, siteverify } = memoryDeps();
  const body = intakeFor();
  const logs = await consoleDuring(async () => {
    const r = await read(await handleQuoteIntake(post(body), deps));
    expect(r).toMatchObject({ status: 200, json: { received: true, requestId: body.requestId } });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });
  expect(logs).toBe("");
  expect(store.status(body.requestId as string)).toEqual({ workItems: 1, transit: 0, delivered: 1 });
  expect(mailer.sent).toHaveLength(1);
  const want = estimateQuote(body.answers as QuoteIntake["answers"], DEFAULT_RATE_SETTINGS);
  for (const c of want.carriers) expect(mailer.sent[0]!.text).toContain(`${c.carrier}: $`);
  expect(mailer.sent[0]!.to).toBe("quotes@sample-agency.example");
  expect(siteverify.calls[0]!.form.get("response")).toBe("token-from-widget");
  expect(siteverify.calls[0]!.form.get("remoteip")).toBe("10.1.0.1");
  expect(siteverify.calls[0]!.form.get("idempotency_key")).toBe(body.requestId);
  const [item] = store.inspect().items;
  expect(item).toMatchObject({ label: NAME, nextStep: "Call back" });
  expect(item!.refs.map((r) => r.kind)).toEqual(["quote_request", "intake_delivery"]);
});

test("the same request id twice: the first result, nothing new, no second email", async () => {
  const { deps, store, mailer } = memoryDeps();
  const body = intakeFor();
  const [a, b] = await Promise.all([handleQuoteIntake(post(body), deps), handleQuoteIntake(post(body), deps)]);
  expect((await read(a)).json).toEqual({ received: true, requestId: body.requestId });
  expect((await read(b)).json).toEqual({ received: true, requestId: body.requestId });
  expect((await read(await handleQuoteIntake(post(body), deps))).status).toBe(200);
  expect(store.status(body.requestId as string)).toEqual({ workItems: 1, transit: 0, delivered: 1 });
  expect(mailer.sent).toHaveLength(1);
});

test("estimates come from the server: the client cannot send prices, and an unknown carrier is refused", async () => {
  const { deps, mailer } = memoryDeps({ rates: () => ({ ...DEFAULT_RATE_SETTINGS, carriers: DEFAULT_RATE_SETTINGS.carriers.slice(0, 2) }) });
  expect((await read(await handleQuoteIntake(post(intakeFor({ estimates: [{ carrier: "Carrier A", cents: 1, period: "month" }] })), deps))).json)
    .toEqual({ error: "invalid_input" });
  // Carrier C is not in this office's rates: the server, not the page, decides what exists.
  expect((await read(await handleQuoteIntake(post(intakeFor({ chosenCarrier: "Carrier C" })), deps))).json).toEqual({ error: "invalid_input" });
  const ok = intakeFor({ chosenCarrier: null });
  expect((await read(await handleQuoteIntake(post(ok), deps))).status).toBe(200);
  const want = estimateQuote(ok.answers as QuoteIntake["answers"], { ...DEFAULT_RATE_SETTINGS, carriers: DEFAULT_RATE_SETTINGS.carriers.slice(0, 2) });
  expect(mailer.sent[0]!.text).not.toContain("Carrier C");
  expect(want.carriers).toHaveLength(2);
});

test("400 invalid_input for anything that is not a QuoteIntake", async () => {
  const { deps, store, mailer } = memoryDeps();
  const cases: Request[] = [
    post(null, { raw: "{not json" }),
    post(intakeFor(), { type: "text/plain" }),
    post(null, { raw: JSON.stringify({ ...intakeFor(), notes: "x".repeat(20_000) }) }),
    post(intakeFor({ turnstileToken: undefined })),
    post(intakeFor({ requestId: "not-a-uuid" })),
    post(intakeFor({ answers: { line: "auto", zip: "9507" } })),
    post(intakeFor({ contact: { name: NAME, phone: "12", best: "pm" } })),
    post(intakeFor({ extra: true })),
    post(intakeFor({ source: "fax" })),
    new Request(`${APP}/api/intake/quote`, { method: "POST", headers: { "content-type": "application/json", origin: APP } }),
  ];
  for (const [i, req] of cases.entries()) {
    expect(await read(await handleQuoteIntake(req, deps)), `case ${i}`).toMatchObject({ status: 400, json: { error: "invalid_input" } });
  }
  expect(mailer.sent).toHaveLength(0);
  expect(store.inspect().items).toHaveLength(0);
});

test("origin rules: the app's own origin or the office's websites; anything else 403 forbidden_origin", async () => {
  const { deps, store } = memoryDeps({ appOrigins: ["https://desk-alias.sample.example"] });
  const status = async (origin: string | null, host?: string) => (await read(await handleQuoteIntake(post(intakeFor(), { origin, host }), deps)));
  for (const bad of [null, "null", "https://evil.example", "http://agency.sample.example", "https://agency.sample.example.evil.example",
    "https://desk.sample.example:8443", "https://agency.sample.example/path"]) {
    expect(await status(bad), String(bad)).toMatchObject({ status: 403, json: { error: "forbidden_origin" } });
  }
  expect(store.inspect().items).toHaveLength(0);
  expect((await status(APP)).status).toBe(200);
  expect((await status("http://desk.sample.example")).status).toBe(200);
  expect((await status("https://desk-alias.sample.example")).status).toBe(200);
  const site = await status(AGENCY_SITE);
  expect(site.status).toBe(200);
  expect(site.headers.get("access-control-allow-origin")).toBe(AGENCY_SITE);
  expect(site.headers.get("vary")).toBe("Origin");
  // A website listed for one office is not allowed for another.
  expect((await read(await handleQuoteIntake(post(intakeFor({ office: "other-office" }), { origin: AGENCY_SITE }), deps))).json)
    .toEqual({ error: "forbidden_origin" });
  expect((await read(await handleQuoteIntake(post(intakeFor({ office: "other-office" })), deps))).status).toBe(200);
});

test("Turnstile: 403 turnstile_failed when siteverify refuses, and nothing is stored or sent", async () => {
  const sv = fakeSiteverify();
  for (const secret of [TURNSTILE_TEST_SECRETS.fail, TURNSTILE_TEST_SECRETS.spent]) {
    const { deps, store, mailer } = memoryDeps({ verifyTurnstile: createTurnstileVerifier(secret, sv.fetchImpl) });
    const r = await read(await handleQuoteIntake(post(intakeFor()), deps));
    expect(r).toMatchObject({ status: 403, json: { error: "turnstile_failed" } });
    expect(store.inspect().items).toHaveLength(0);
    expect(mailer.sent).toHaveLength(0);
  }
  const down = memoryDeps({ verifyTurnstile: createTurnstileVerifier(TURNSTILE_TEST_SECRETS.pass, (async () => { throw new Error("down"); }) as typeof fetch) });
  expect((await read(await handleQuoteIntake(post(intakeFor()), down.deps))).json).toEqual({ error: "turnstile_failed" });
});

test("404 not_found, 503 not_configured, 401 for phone requests without a staff session", async () => {
  const { deps, store } = memoryDeps();
  expect((await read(await handleQuoteIntake(post(intakeFor({ office: "nowhere" })), deps)))).toMatchObject({ status: 404, json: { error: "not_found" } });
  expect((await read(await handleQuoteIntake(post(intakeFor({ office: "no-mailbox" })), deps)))).toMatchObject({ status: 503, json: { error: "not_configured" } });
  const phone = intakeFor({ source: "phone", turnstileToken: undefined });
  expect((await read(await handleQuoteIntake(post(phone, { auth: "Bearer whatever" }), deps)))).toMatchObject({ status: 401, json: { error: "session_required" } });
  expect(store.inspect().items).toHaveLength(0);
});

test("429 rate_limited per client address and per office", async () => {
  const { deps } = memoryDeps({
    ipLimiter: createMemoryRateLimiter(INTAKE_LIMITS.perIp),
    officeLimiter: createMemoryRateLimiter({ limit: 15, windowMs: 60_000 }),
  });
  const codes: number[] = [];
  for (let i = 0; i < INTAKE_LIMITS.perIp.limit + 1; i++) codes.push((await handleQuoteIntake(post(intakeFor(), { ip: "10.9.9.9" }), deps)).status);
  expect(codes.slice(0, -1).every((c) => c === 200)).toBe(true);
  expect(codes.at(-1)).toBe(429);
  expect((await read(await handleQuoteIntake(post(intakeFor(), { ip: "10.9.9.9" }), deps))).json).toEqual({ error: "rate_limited" });
  // Other addresses go on until the office's own cap (15 in this test).
  const more: number[] = [];
  for (let i = 0; i < 6; i++) more.push((await handleQuoteIntake(post(intakeFor(), { ip: `10.8.0.${i}` }), deps)).status);
  expect(more).toEqual([200, 200, 200, 200, 200, 429]);
});

test("the mailbox fails: still received, the sealed copy kept (expiring) and the work item says to call back", async () => {
  const { deps, store, mailer } = memoryDeps();
  mailer.failNext();
  const body = intakeFor();
  const logs = await consoleDuring(async () => {
    expect((await read(await handleQuoteIntake(post(body), deps))).json).toEqual({ received: true, requestId: body.requestId });
  });
  expect(logs).toBe("");
  expect(store.status(body.requestId as string)).toEqual({ workItems: 1, transit: 1, delivered: 0 });
  expect(store.inspect().items[0]!.nextStep).toBe("Not delivered, call back from the desk");
  const [sealed] = [...store.inspect().transit.values()];
  expect(sealed!.sealed.toString("latin1")).not.toContain(NAME);
  expect(sealed!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(3 * 24 * 3600 * 1000);
  // A repeat does not send again; the office calls back from the desk.
  expect((await read(await handleQuoteIntake(post(body), deps))).status).toBe(200);
  expect(mailer.sent).toHaveLength(0);
});

test("an unexpected failure is a 500 with only an error name in the log, never the request", async () => {
  const { deps } = memoryDeps();
  deps.store.accept = async () => { throw Object.assign(new Error(`insert failed for ${NAME} ${PHONE}`), { name: "PostgresError", code: "XX000" }); };
  const logs = await consoleDuring(async () => {
    expect((await read(await handleQuoteIntake(post(intakeFor()), deps))).json).toEqual({ error: "server_error" });
  });
  expect(logs).toBe("intake quote: PostgresError XX000");
  expect(logs).not.toContain(NAME);
});

test("CORS preflight answers https origins; the POST is what checks the office", () => {
  const pre = (origin?: string) => handleIntakeOptions(new Request(`${APP}/api/intake/quote`, { method: "OPTIONS", headers: origin ? { origin } : {} }));
  const ok = pre(AGENCY_SITE);
  expect(ok.status).toBe(204);
  expect(ok.headers.get("access-control-allow-origin")).toBe(AGENCY_SITE);
  expect(ok.headers.get("access-control-allow-methods")).toBe("POST");
  expect(ok.headers.get("access-control-allow-headers")).toBe("content-type");
  for (const o of [undefined, "http://agency.sample.example", "null", "https://agency.sample.example/x"]) {
    expect(pre(o).headers.get("access-control-allow-origin")).toBeNull();
  }
});

test("the runtime: demo uses the memory store and mailer; production needs every setting", () => {
  const demo = createIntakeRuntime({ NODE_ENV: "production", AGENCY_DEMO: "1" });
  expect(demo.demo).not.toBeNull();
  expect(demoOffice().id).toBe(DEMO_OFFICE_ID);
  expect(createIntakeRuntime({ NODE_ENV: "development" }).demo).not.toBeNull();
  const full = {
    NODE_ENV: "production", DATABASE_URL: "postgres://x@localhost/none", TRANSIT_KEY: randomBytes(32).toString("base64"),
    TURNSTILE_SECRET: TURNSTILE_TEST_SECRETS.pass, RESEND_API_KEY: "re_test_key_not_real", INTAKE_FROM: "intake@desk.sample.example",
  };
  expect(createIntakeRuntime(full).demo).toBeNull();
  for (const k of ["DATABASE_URL", "TRANSIT_KEY", "TURNSTILE_SECRET", "RESEND_API_KEY", "INTAKE_FROM"] as const) {
    expect(() => createIntakeRuntime({ ...full, [k]: "" }), k).toThrow(IntakeNotConfigured);
  }
  expect(() => createIntakeRuntime({ ...full, TRANSIT_KEY: randomBytes(16).toString("base64") })).toThrow(IntakeNotConfigured);
});

// ---- The browser side ---------------------------------------------------------------------------------------

test("submitIntake: a fresh token replaces the placeholder, a double tap sends once, a failure can be retried", async () => {
  const sent: Record<string, unknown>[] = [];
  let reply: () => Response = () => Response.json({ received: true, requestId: "x" });
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    await new Promise((r) => setTimeout(r, 20));
    return reply();
  }) as typeof fetch;
  let tokens = 0;
  const token = async () => `fresh-token-${++tokens}`;
  const intake = { ...intakeFor({ turnstileToken: turnstileTokenStub() }) } as unknown as QuoteIntake;
  const before = stubRequestCount();
  const [a, b] = [submitIntake(intake, { fetch: fetchImpl, token }), submitIntake(intake, { fetch: fetchImpl, token })];
  expect(b).toBe(a);
  expect(await a).toEqual({ ok: true, requestId: intake.requestId, sent: true });
  expect(sent).toHaveLength(1);
  expect(sent[0]!.turnstileToken).toBe("fresh-token-1");
  expect(stubRequestCount()).toBe(before + 1);
  expect(await submitIntake(intake, { fetch: fetchImpl, token })).toEqual({ ok: true, requestId: intake.requestId, sent: true });
  expect(sent).toHaveLength(1);

  const other = { ...intake, requestId: randomUUID() };
  reply = () => Response.json({ error: "turnstile_failed" }, { status: 403 });
  expect(await submitIntake(other, { fetch: fetchImpl, token })).toEqual({ ok: false, requestId: other.requestId, error: "turnstile_failed" });
  reply = () => Response.json({ received: true, requestId: other.requestId });
  expect(await submitIntake(other, { fetch: fetchImpl, token })).toMatchObject({ ok: true });
  expect(sent.at(-1)!.turnstileToken).toBe("fresh-token-3");

  const noToken = { ...intake, requestId: randomUUID() };
  expect(await submitIntake(noToken, { fetch: fetchImpl, token: async () => null })).toEqual({ ok: false, requestId: noToken.requestId, error: "turnstile" });
  const offline = { ...intake, requestId: randomUUID() };
  expect(await submitIntake(offline, { fetch: (async () => { throw new TypeError("offline"); }) as typeof fetch, token }))
    .toEqual({ ok: false, requestId: offline.requestId, error: "network" });
  const weird = { ...intake, requestId: randomUUID() };
  expect(await submitIntake(weird, { fetch: (async () => new Response("<html>", { status: 502 })) as typeof fetch, token }))
    .toEqual({ ok: false, requestId: weird.requestId, error: "network" });
  // Phone requests carry no Turnstile token.
  const phone = { ...intake, requestId: randomUUID(), source: "phone" as const, turnstileToken: undefined };
  reply = () => Response.json({ received: true, requestId: phone.requestId });
  await submitIntake(phone, { fetch: fetchImpl, token: async () => { throw new Error("not asked"); } });
  expect(sent.at(-1)!.turnstileToken).toBeUndefined();
});

// ---- The route on Postgres ----------------------------------------------------------------------------------

test.describe("on the real store (local PostgreSQL)", () => {
  test.describe.configure({ mode: "serial" });
  let t: TestDb | null = null;
  const KEY = randomBytes(32);
  const SECRET = "intake-lib-test-secret-0123456789abcdef";
  const saved: Record<string, string | undefined> = {};

  // eslint-disable-next-line no-empty-pattern
  test.beforeAll(({}, info) => {
    test.skip(info.project.name !== "desktop", "Node only: run once");
    test.skip(!pgAvailable(), "needs the local test PostgreSQL");
    t = createTestDb("e2eintake");
    t.psql(`update public.offices set settings = '{"carriers": ["Carrier A"], "websites": ["${AGENCY_SITE}"], "intake_email": "quotes@office-a.example"}'
             where slug = 'office-a'`);
    connect(t.url);
    for (const k of ["SUPABASE_JWT_SECRET", "SUPABASE_JWKS_URL", "SUPABASE_URL", "NODE_ENV"]) saved[k] = process.env[k];
    process.env.SUPABASE_JWT_SECRET = SECRET;
    delete process.env.SUPABASE_JWKS_URL;
    delete process.env.SUPABASE_URL;
  });
  test.afterAll(async () => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await disconnect();
    t?.drop();
  });

  const pgDeps = () => {
    const mailer = createMemoryMailer();
    const sv = fakeSiteverify();
    const deps: IntakeDeps = {
      store: createPgIntakeStore({ key: KEY }), mailer, verifyTurnstile: createTurnstileVerifier(TURNSTILE_TEST_SECRETS.pass, sv.fetchImpl),
      ipLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }), officeLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
      rates: () => DEFAULT_RATE_SETTINGS,
    };
    return { deps, mailer };
  };

  test("delivered: one work item, the message id on it, no transit copy left, nothing of the request in the tables", async () => {
    const { deps, mailer } = pgDeps();
    const body = intakeFor({ office: "office-a" });
    const logs = await consoleDuring(async () => {
      const [a, b] = await Promise.all([handleQuoteIntake(post(body, { origin: AGENCY_SITE }), deps), handleQuoteIntake(post(body), deps)]);
      expect((await read(a)).json).toEqual({ received: true, requestId: body.requestId });
      expect((await read(b)).json).toEqual({ received: true, requestId: body.requestId });
    });
    expect(logs).toBe("");
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.to).toBe("quotes@office-a.example");
    const ref = refExternalId(body.requestId as string);
    const item = t!.psql(`select w.label || '|' || w.next_step || '|' || w.language from public.work_items w
      join public.work_refs r on r.work_item_id = w.id where r.kind = 'quote_request' and r.external_id = '${ref}'`);
    expect(item).toBe(`${NAME}|Call back|es`);
    expect(t!.psql(`select count(*) from public.work_refs r join public.work_refs q on q.work_item_id = r.work_item_id
      where q.external_id = '${ref}' and r.system = 'email' and r.kind = 'intake_delivery' and r.external_id = '${refExternalId(mailer.sent[0]!.id)}'`)).toBe("1");
    expect(t!.psql(`select count(*) from public.transit_records t join public.work_refs r on r.work_item_id = t.work_item_id
      where r.external_id = '${ref}'`)).toBe("0");
    expect(t!.psql(`select count(*) from public.activity a join public.work_refs r on r.work_item_id = a.work_item_id
      where r.external_id = '${ref}' and a.action = 'transit.deleted'`)).toBe("1");
    const dump = t!.psql(`select concat_ws('|', (select string_agg(x::text, '|') from public.work_items x),
      (select string_agg(x::text, '|') from public.work_refs x), (select string_agg(x::text, '|') from public.activity x))`);
    expect(dump).not.toContain(PHONE);
    expect(dump).not.toContain("95076");
  });

  test("not delivered: the copy stays sealed and expiring, the work item says to call back from the desk", async () => {
    const { deps, mailer } = pgDeps();
    mailer.failNext();
    const body = intakeFor({ office: "office-a" });
    expect((await read(await handleQuoteIntake(post(body), deps))).json).toEqual({ received: true, requestId: body.requestId });
    const ref = refExternalId(body.requestId as string);
    expect(t!.psql(`select w.next_step from public.work_items w join public.work_refs r on r.work_item_id = w.id
      where r.external_id = '${ref}'`)).toBe("Not delivered, call back from the desk");
    expect(t!.psql(`select t.purpose || '|' || (t.expires_at - t.created_at)::text || '|' || (encode(t.payload, 'escape') like '%${PHONE}%')
      from public.transit_records t join public.work_refs r on r.work_item_id = t.work_item_id where r.external_id = '${ref}'`))
      .toBe("quote_request|3 days|false");
  });

  test("a name the work list refuses is 400; phone requests need a two-step staff session of that office", async () => {
    const { deps, mailer } = pgDeps();
    expect((await read(await handleQuoteIntake(post(intakeFor({ office: "office-a", contact: { name: "Rosa 123-45-6789", phone: PHONE, best: "pm" } })), deps))).json)
      .toEqual({ error: "invalid_input" });
    expect((await read(await handleQuoteIntake(post(intakeFor({ office: "office-c" })), deps))).json).toEqual({ error: "not_configured" });
    expect((await read(await handleQuoteIntake(post(intakeFor({ office: "office-z" })), deps))).json).toEqual({ error: "not_found" });
    const phone = (over: Record<string, unknown> = {}) => intakeFor({ office: "office-a", source: "phone", turnstileToken: undefined, ...over });
    const token = async (user: string, aal = "aal2") => `Bearer ${await signHs256(staffPayload(tid(user), { aal }), SECRET)}`;
    expect((await read(await handleQuoteIntake(post(phone(), { origin: null }), deps))).status).toBe(401);
    expect((await read(await handleQuoteIntake(post(phone(), { origin: null, auth: await token("b_agent") }), deps))).status).toBe(401);
    expect((await read(await handleQuoteIntake(post(phone(), { origin: null, auth: await token("a_agent", "aal1") }), deps))).status).toBe(401);
    expect(mailer.sent).toHaveLength(0);
    const ok = phone();
    expect((await read(await handleQuoteIntake(post(ok, { origin: null, auth: await token("a_front_desk") }), deps))).json)
      .toEqual({ received: true, requestId: ok.requestId });
    expect(mailer.sent[0]!.text).toContain("Quote request taken by phone at the desk");
  });
});
