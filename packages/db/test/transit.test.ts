// AD-031: sealed transit payloads (AES-256-GCM bound to the office) and the transit calls on the service path.
// The sealing tests need nothing; the database tests run on the local PostgreSQL 16 and skip when it is not running.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, pgAvailable, tid, type TestDb } from "./pg.ts";
import { asService, asStaff, connect, disconnect } from "../src/index.ts";
import {
  deleteTransit, openPayload, parseTransitKey, putTransit, sealPayload, takeTransit, TransitKeyInvalid,
  TransitNotConfigured, TransitNotService, TransitOpenFailed, transitKey,
} from "../src/transit.ts";

const KEY = randomBytes(32);
const OFFICE_A = tid("office_a");
const OFFICE_B = tid("office_b");
const SAMPLE = { contact: { name: "Rosa Ejemplo", phone: "5550100100" }, answers: { line: "renters", zip: "95076" } };

describe("sealPayload / openPayload", () => {
  it("round trips JSON, with a fresh nonce every time", () => {
    const a = sealPayload(SAMPLE, KEY, OFFICE_A);
    const b = sealPayload(SAMPLE, KEY, OFFICE_A);
    expect(openPayload(a, KEY, OFFICE_A)).toEqual(SAMPLE);
    expect(a[0]).toBe(1);
    expect(a.equals(b)).toBe(false);
    expect(a.subarray(1, 13).equals(b.subarray(1, 13))).toBe(false);
    // Nothing of the payload is readable in the sealed bytes.
    expect(a.toString("latin1")).not.toContain("Rosa");
    expect(a.toString("latin1")).not.toContain("5550100100");
    // Office ids are compared without case.
    expect(openPayload(a, KEY, OFFICE_A.toUpperCase())).toEqual(SAMPLE);
  });

  it("refuses the wrong key", () => {
    const sealed = sealPayload(SAMPLE, KEY, OFFICE_A);
    expect(() => openPayload(sealed, randomBytes(32), OFFICE_A)).toThrow(TransitOpenFailed);
  });

  it("refuses another office: the office id is authenticated data", () => {
    const sealed = sealPayload(SAMPLE, KEY, OFFICE_A);
    expect(() => openPayload(sealed, KEY, OFFICE_B)).toThrow(TransitOpenFailed);
    expect(() => openPayload(sealed, KEY, "not-an-office")).toThrow(TransitOpenFailed);
  });

  it("refuses any changed byte, a cut payload and an unknown version", () => {
    const sealed = sealPayload(SAMPLE, KEY, OFFICE_A);
    for (const at of [0, 1, 12, 13, sealed.length - 17, sealed.length - 1]) {
      const bad = Buffer.from(sealed);
      bad[at] = bad[at]! ^ 0x01;
      expect(() => openPayload(bad, KEY, OFFICE_A)).toThrow(TransitOpenFailed);
    }
    expect(() => openPayload(sealed.subarray(0, sealed.length - 1), KEY, OFFICE_A)).toThrow(TransitOpenFailed);
    expect(() => openPayload(sealed.subarray(0, 20), KEY, OFFICE_A)).toThrow(TransitOpenFailed);
    expect(() => openPayload(Buffer.alloc(0), KEY, OFFICE_A)).toThrow(TransitOpenFailed);
  });

  it("refuses keys that are not 32 bytes, and failures say nothing about the payload", () => {
    for (const k of [randomBytes(16), randomBytes(31), randomBytes(33), Buffer.alloc(0)]) {
      expect(() => sealPayload(SAMPLE, k, OFFICE_A)).toThrow(TransitKeyInvalid);
      expect(() => openPayload(Buffer.alloc(64), k, OFFICE_A)).toThrow(TransitKeyInvalid);
    }
    try {
      openPayload(sealPayload(SAMPLE, KEY, OFFICE_A), randomBytes(32), OFFICE_A);
    } catch (e) {
      expect((e as Error).message).toBe("transit payload did not open");
      expect(JSON.stringify(e)).not.toContain("Rosa");
    }
  });
});

describe("TRANSIT_KEY", () => {
  it("is base64 of exactly 32 bytes; anything else is refused without repeating it", () => {
    const text = KEY.toString("base64");
    expect(parseTransitKey(text).equals(KEY)).toBe(true);
    expect(transitKey({ TRANSIT_KEY: text }).equals(KEY)).toBe(true);
    expect(() => transitKey({})).toThrow(TransitNotConfigured);
    expect(() => transitKey({ TRANSIT_KEY: "" })).toThrow(TransitNotConfigured);
    const bad = [
      randomBytes(16).toString("base64"), randomBytes(31).toString("base64"), randomBytes(33).toString("base64"),
      randomBytes(64).toString("base64"), KEY.toString("base64url"), KEY.toString("hex"), text.slice(0, -1), `${text}==`,
      "x".repeat(43) + "=", text.replace(/.$/, "!"),
    ];
    for (const b of bad) {
      let message = "";
      try { parseTransitKey(b); } catch (e) { expect(e).toBeInstanceOf(TransitKeyInvalid); message = (e as Error).message; }
      expect(message).toBe("TRANSIT_KEY must be base64 of exactly 32 bytes");
      expect(message).not.toContain(b);
    }
  });
});

describe.skipIf(!pgAvailable())("transit records on the service path (local PostgreSQL)", () => {
  let t: TestDb;
  beforeAll(() => {
    t = createTestDb("dbtransit");
    connect(t.url);
  });
  afterAll(async () => {
    await disconnect();
    t?.drop();
  });
  const svc = <T>(fn: Parameters<typeof asService<T>>[1], officeId = OFFICE_A) => asService({ job: "test.transit", officeId }, fn);

  it("puts a sealed payload with the purpose's expiry, and only the sealed bytes reach the table", async () => {
    const put = await svc((sql) => putTransit(sql, { officeId: OFFICE_A, purpose: "quote_request", workItemId: null, payload: SAMPLE, key: KEY }));
    const row = t.psql(`select purpose, expires_at - created_at, encode(payload, 'escape') like '%Rosa%'
                          from public.transit_records where id = '${put.id}'`);
    expect(row).toBe("quote_request|3 days|f");
    const hex = t.psql(`select encode(payload, 'hex') from public.transit_records where id = '${put.id}'`);
    expect(openPayload(Buffer.from(hex, "hex"), KEY, OFFICE_A)).toEqual(SAMPLE);
    await expect(svc((sql) => putTransit(sql, { officeId: OFFICE_A, purpose: "quote_request", workItemId: null, payload: SAMPLE, key: KEY, days: 4 })))
      .rejects.toThrow(RangeError);
  });

  it("takes (opens and deletes) only this office's live record", async () => {
    const put = await svc((sql) => putTransit(sql, { officeId: OFFICE_A, purpose: "quote_request", workItemId: null, payload: SAMPLE, key: KEY }));
    const target = { officeId: OFFICE_A, id: put.id, purpose: "quote_request" as const };
    expect(await svc((sql) => takeTransit(sql, { ...target, officeId: OFFICE_B }, KEY), OFFICE_B)).toBeNull();
    expect(await svc((sql) => takeTransit(sql, { ...target, purpose: "email_attachment" }, KEY))).toBeNull();
    await expect(svc((sql) => takeTransit(sql, target, randomBytes(32)))).rejects.toThrow(TransitOpenFailed);
    expect(await svc((sql) => takeTransit(sql, target, KEY))).toEqual(SAMPLE);
    expect(t.psql(`select count(*) from public.transit_records where id = '${put.id}'`)).toBe("0");
    expect(t.psql(`select action from public.activity where subject_id = '${put.id}'`)).toBe("transit.deleted");
    expect(await svc((sql) => takeTransit(sql, target, KEY))).toBeNull();
  });

  it("deletes with a reason, and refuses to run outside the service path", async () => {
    const put = await svc((sql) => putTransit(sql, { officeId: OFFICE_A, purpose: "quote_request", workItemId: null, payload: SAMPLE, key: KEY }));
    const target = { officeId: OFFICE_A, id: put.id, purpose: "quote_request" as const };
    expect(await svc((sql) => deleteTransit(sql, { ...target, officeId: OFFICE_B, reason: "handed_off" }), OFFICE_B)).toBe(false);
    const staff = { sub: tid("a_owner"), role: "authenticated" as const, aal: "aal2" as const };
    await expect(asStaff(staff, (sql) => deleteTransit(sql, { ...target, reason: "handed_off" }))).rejects.toThrow(TransitNotService);
    await expect(asStaff(staff, (sql) => putTransit(sql, { officeId: OFFICE_A, purpose: "quote_request", workItemId: null, payload: SAMPLE, key: KEY })))
      .rejects.toThrow(TransitNotService);
    expect(await svc((sql) => deleteTransit(sql, { ...target, reason: "handed_off" }))).toBe(true);
    expect(await svc((sql) => deleteTransit(sql, { ...target, reason: "handed_off" }))).toBe(false);
  });
});
