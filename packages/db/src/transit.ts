// Transit records (AD-031): what moves between systems, held only while it moves (supabase/migrations/0005).
// The app encrypts every payload before it reaches the database, which never sees the key:
//   AES-256-GCM, a random 12-byte nonce per payload, and the office id as additional authenticated data, so a payload
//   copied into another office's row does not open. Stored as  version (1 byte) | nonce (12) | ciphertext | tag (16).
// The key is TRANSIT_KEY: base64 of exactly 32 random bytes (`openssl rand -base64 32`). Anything else is refused.
// putTransit, takeTransit and deleteTransit run inside an asService transaction (they check the role). Nothing here
// logs, and no error carries a payload, a key or a database value.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { TRANSIT_MAX_DAYS, TransitPurpose as TransitPurposeSchema } from "@agency/core";
import type { TxSql } from "./client.ts";

const VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TransitPurpose = "tax_document" | "quote_request" | "email_attachment";

/** TRANSIT_KEY is missing: the server cannot hold anything in transit. */
export class TransitNotConfigured extends Error {
  constructor() {
    super("TRANSIT_KEY is not set");
    this.name = "TransitNotConfigured";
  }
}

/** TRANSIT_KEY (or a key passed in) is not base64 of exactly 32 bytes. The message never repeats the value. */
export class TransitKeyInvalid extends Error {
  constructor() {
    super("TRANSIT_KEY must be base64 of exactly 32 bytes");
    this.name = "TransitKeyInvalid";
  }
}

/** A sealed payload did not open: wrong key, wrong office, unknown version, or changed bytes. No detail is given. */
export class TransitOpenFailed extends Error {
  constructor() {
    super("transit payload did not open");
    this.name = "TransitOpenFailed";
  }
}

/** A transit function was called outside an asService transaction. */
export class TransitNotService extends Error {
  constructor() {
    super("transit records are only reached on the service path");
    this.name = "TransitNotService";
  }
}

/** The 32-byte key from its base64 text. Strict: standard base64 with padding, exactly 32 bytes. */
export function parseTransitKey(text: string | undefined | null): Buffer {
  if (typeof text !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(text.trim())) throw new TransitKeyInvalid();
  const key = Buffer.from(text.trim(), "base64");
  if (key.length !== KEY_BYTES || key.toString("base64") !== text.trim()) throw new TransitKeyInvalid();
  return key;
}

/** The key from TRANSIT_KEY. Throws TransitNotConfigured when it is not set, TransitKeyInvalid when it is wrong. */
export function transitKey(env: Record<string, string | undefined> = process.env): Buffer {
  const text = env.TRANSIT_KEY;
  if (text === undefined || text === "") throw new TransitNotConfigured();
  return parseTransitKey(text);
}

function checkKey(key: Uint8Array): Buffer {
  if (!(key instanceof Uint8Array) || key.length !== KEY_BYTES) throw new TransitKeyInvalid();
  return Buffer.from(key);
}

/** The additional authenticated data: binds a payload to its format version and its office. */
const aad = (officeId: string) => {
  if (!UUID.test(officeId)) throw new TransitOpenFailed();
  return Buffer.from(`agency-desk/transit/v${VERSION}/${officeId.toLowerCase()}`, "utf8");
};

/** Encrypts a JSON value for one office. */
export function sealPayload(json: unknown, key: Uint8Array, officeId: string): Buffer {
  const k = checkKey(key);
  const text = JSON.stringify(json);
  if (text === undefined) throw new TypeError("payload must be JSON");
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", k, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad(officeId));
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), nonce, body, cipher.getAuthTag()]);
}

/** Decrypts a payload sealed for this office with this key, or throws TransitOpenFailed. */
export function openPayload(bytes: Uint8Array, key: Uint8Array, officeId: string): unknown {
  const k = checkKey(key);
  const b = Buffer.from(bytes);
  if (b.length < 1 + NONCE_BYTES + TAG_BYTES || b[0] !== VERSION) throw new TransitOpenFailed();
  try {
    const decipher = createDecipheriv("aes-256-gcm", k, b.subarray(1, 1 + NONCE_BYTES), { authTagLength: TAG_BYTES });
    decipher.setAAD(aad(officeId));
    decipher.setAuthTag(b.subarray(b.length - TAG_BYTES));
    const text = Buffer.concat([decipher.update(b.subarray(1 + NONCE_BYTES, b.length - TAG_BYTES)), decipher.final()]).toString("utf8");
    return JSON.parse(text);
  } catch {
    throw new TransitOpenFailed();
  }
}

async function requireService(sql: TxSql) {
  const [r] = await sql<{ u: string }[]>`select current_user::text as u`;
  if (r?.u !== "service_role") throw new TransitNotService();
}

export interface PutTransit {
  officeId: string;
  purpose: TransitPurpose;
  workItemId: string | null;
  payload: unknown;
  key: Uint8Array;
  /** Days until it expires; at most (and by default) TRANSIT_MAX_DAYS for the purpose. */
  days?: number;
}

/** Seals the payload and stores it as a transit record. Returns the record's id and expiry. */
export async function putTransit(sql: TxSql, t: PutTransit): Promise<{ id: string; expiresAt: Date }> {
  const purpose = TransitPurposeSchema.parse(t.purpose);
  const max = TRANSIT_MAX_DAYS[purpose];
  const days = t.days ?? max;
  if (!Number.isInteger(days) || days < 1 || days > max) throw new RangeError("transit days out of range");
  await requireService(sql);
  const sealed = sealPayload(t.payload, t.key, t.officeId);
  const [row] = await sql<{ id: string; expires_at: Date }[]>`
    insert into public.transit_records (office_id, work_item_id, purpose, payload, expires_at)
    values (${t.officeId}, ${t.workItemId}, ${purpose}, ${sealed}::bytea, now() + make_interval(days => ${days}::int))
    returning id, expires_at`;
  return { id: row!.id, expiresAt: row!.expires_at };
}

export interface TransitTarget {
  officeId: string;
  id: string;
  purpose: TransitPurpose;
}

/**
 * Hand-off: opens a live (unexpired) record of this office and purpose and deletes it in the same transaction, with
 * reason handed_off. Returns the payload, or null when there is no such record (gone, expired or another office's).
 */
export async function takeTransit(sql: TxSql, t: TransitTarget, key: Uint8Array): Promise<unknown | null> {
  if (!UUID.test(t.id)) return null;
  await requireService(sql);
  const [row] = await sql<{ payload: Buffer | null }[]>`
    select payload from public.transit_records
     where id = ${t.id} and office_id = ${t.officeId} and purpose = ${t.purpose} and expires_at > now()
     for update`;
  if (!row?.payload) return null;
  const value = openPayload(row.payload, key, t.officeId);
  await deleteTransit(sql, { ...t, reason: "handed_off" });
  return value;
}

/**
 * Deletes one record of this office and purpose. The deletion trigger logs it (transit.deleted or transit.purged) and
 * queues its file, if any, with the reason. Returns false when there was nothing to delete.
 */
export async function deleteTransit(
  sql: TxSql, t: TransitTarget & { reason: "handed_off" | "rejected" | "deleted" },
): Promise<boolean> {
  if (!UUID.test(t.id)) return false;
  if (!["handed_off", "rejected", "deleted"].includes(t.reason)) throw new RangeError("unknown reason");
  await requireService(sql);
  await sql`select set_config('app.transit_delete_reason', ${t.reason}, true)`;
  const gone = await sql`
    delete from public.transit_records where id = ${t.id} and office_id = ${t.officeId} and purpose = ${t.purpose}`;
  await sql`select set_config('app.transit_delete_reason', '', true)`;
  return gone.count > 0;
}
