// Server only. The upload demo (AGENCY_DEMO=1) without memory, so it works whichever serverless instance answers a
// request (Vercel runs /api/upload/new-client, /u/<token>, /u/s and /u/upload in separate instances):
// - A link made by the new-client form is a signed token that carries what ResolvedLink needs: office id, work item
//   id, language, source, awaiting confirmation and expiry. No name, phone or email: those stay out of the token, and
//   the demo keeps them nowhere. Any instance resolves it by its signature and expiry; a tampered or expired token is
//   the same dead link as any other.
// - The six seeded demo links (demo-data.ts) are fixed in code, so every instance knows them by their hash already.
// - A file is checked in full (handler.ts) and then discarded: nothing is written. Which checklist items a browser's
//   files ticked is kept in a signed httpOnly cookie (GOT_COOKIE), so the page shows the ticks after a reload on any
//   instance. The file does not say which item it is for, so the demo ticks the next item still to come, in order;
//   a sample document (samples.ts) ticks the next one for its own form.
// Production never comes here: createUploadDeps uses this only in demo mode, and demoSigner() refuses elsewhere.
import { createHash } from "node:crypto";
import type { ChecklistItem } from "@agency/core/contracts";
import { UPLOAD_LINK_MAX_DAYS } from "@agency/core/contracts";
import { DEMO_OFFICE, DEMO_TOKENS, DEMO_WORK_ITEM_ID, demoChecklist } from "./demo-data.ts";
import { sampleFormOf } from "./samples.ts";
import { bytesUuid, demoSigner, uuidBytes } from "./demo-sign.ts";
import { DAY_MS, transitExpiry, type ClientUploadSource, type PublicOffice, type ResolvedLink, type UploadStore } from "./store.ts";
import { cookieSecure, UPLOAD_COOKIE_MAX_AGE } from "./session.ts";
import { hashToken, isTokenShape } from "./token.ts";

type Env = Record<string, string | undefined>;

/** The ticks cookie: Path=/u like the upload cookie, httpOnly, signed. */
export const GOT_COOKIE = "ad_upload_got";

const LINK_PURPOSE = "upload-link/v1";
const GOT_PURPOSE = "upload-got/v1";
const LINK_VERSION = 1;
const LINK_PAYLOAD = 40;
/** How many checklist items the ticks can name. */
const MAX_TICKS = 32;

const OFFICES: PublicOffice[] = [{ ...DEMO_OFFICE }];

export interface DemoLinkFacts {
  officeId: string;
  workItemId: string;
  language: "en" | "es";
  source: ClientUploadSource;
  awaitingConfirmation: boolean;
  expiresAt: Date;
}

export interface DemoTicks {
  /** indexes into the link's checklist */
  items: number[];
  files: number;
}

export interface DemoUploads {
  /** A signed demo link token's link, or null (not one, tampered, expired, unknown office). */
  resolve(token: string, now: Date): ResolvedLink | null;
  /** A new signed link token. */
  issue(facts: DemoLinkFacts): string;
  /** The ticks for this link from the ticks cookie's value; none when it is missing, tampered or for another link. */
  ticks(cookieValue: string | null | undefined, token: string): DemoTicks;
  /**
   * Ticks one more file: the next item still to come, if any. A sample document (samples.ts, sent under its own file
   * name) ticks the first item still to come for its form instead, so a sample W-2 ticks a W-2.
   */
  tick(prev: DemoTicks, checklist: ChecklistItem[], fileName?: string): DemoTicks;
  /** The Set-Cookie for these ticks. */
  ticksCookie(ticks: DemoTicks, token: string, requestUrl: string): string;
}

const OUTSTANDING = new Set<ChecklistItem["status"]>(["requested", "expected"]);
const fingerprint = (token: string) => createHash("sha256").update(`ticks:${token}`).digest().subarray(0, 8);

export function createDemoUploads(env: Env): DemoUploads {
  const signer = demoSigner(env);
  return {
    resolve(token, now) {
      if (!isTokenShape(token)) return null;
      const p = signer.open(LINK_PURPOSE, token, 128);
      if (!p || p.length !== LINK_PAYLOAD || p[0] !== LINK_VERSION) return null;
      const flags = p[1]!;
      const expires = p.readUIntBE(2, 6);
      if (expires <= now.getTime() || expires > now.getTime() + UPLOAD_LINK_MAX_DAYS * DAY_MS) return null;
      const officeId = bytesUuid(p.subarray(8, 24));
      const office = OFFICES.find((o) => o.id === officeId);
      if (!office) return null;
      const workItemId = bytesUuid(p.subarray(24, 40));
      return {
        linkId: workItemId, officeId, officeName: office.name, officePhone: office.phone, workItemId,
        language: flags & 1 ? "es" : "en",
        source: flags & 2 ? "new_client_form" : "client_link",
        awaitingConfirmation: (flags & 4) !== 0,
      };
    },

    issue(f) {
      const office = uuidBytes(f.officeId);
      const work = uuidBytes(f.workItemId);
      if (!office || !work) throw new Error("bad demo link");
      const p = Buffer.alloc(LINK_PAYLOAD);
      p[0] = LINK_VERSION;
      p[1] = (f.language === "es" ? 1 : 0) | (f.source === "new_client_form" ? 2 : 0) | (f.awaitingConfirmation ? 4 : 0);
      p.writeUIntBE(f.expiresAt.getTime(), 2, 6);
      office.copy(p, 8);
      work.copy(p, 24);
      return signer.seal(LINK_PURPOSE, p);
    },

    ticks(cookieValue, token) {
      const none = { items: [], files: 0 };
      const p = signer.open(GOT_PURPOSE, cookieValue, 256);
      if (!p || p.length !== 14 || !p.subarray(0, 8).equals(fingerprint(token))) return none;
      const mask = p.readUInt32BE(8);
      const items: number[] = [];
      for (let i = 0; i < MAX_TICKS; i++) if (mask & (2 ** i)) items.push(i);
      return { items, files: p.readUInt16BE(12) };
    },

    tick(prev, checklist, fileName) {
      const open = (c: ChecklistItem, i: number) => i < MAX_TICKS && OUTSTANDING.has(c.status) && !prev.items.includes(i);
      const form = sampleFormOf(fileName);
      const forForm = form ? checklist.findIndex((c, i) => open(c, i) && c.expected === form) : -1;
      const next = forForm >= 0 ? forForm : checklist.findIndex(open);
      return { items: next < 0 ? prev.items : [...prev.items, next].sort((a, b) => a - b), files: Math.min(prev.files + 1, 0xffff) };
    },

    ticksCookie(ticks, token, requestUrl) {
      const p = Buffer.alloc(14);
      fingerprint(token).copy(p, 0);
      p.writeUInt32BE(ticks.items.reduce((m, i) => (i < MAX_TICKS ? m + 2 ** i : m), 0), 8);
      p.writeUInt16BE(ticks.files, 12);
      return [
        `${GOT_COOKIE}=${signer.seal(GOT_PURPOSE, p)}`, "Path=/u", `Max-Age=${UPLOAD_COOKIE_MAX_AGE}`, "HttpOnly", "SameSite=Lax",
        ...(cookieSecure(requestUrl) ? ["Secure"] : []),
      ].join("; ");
    },
  };
}

/**
 * The demo's UploadStore: fixed in code, holds nothing. The seeded links resolve by hash (the same table on every
 * instance); uploads are accepted and their bytes discarded; a new-client request keeps nothing (the link is the
 * signed token). Since nothing is kept, nothing may be read: mayRead is always false.
 */
export function createDemoStore(now: () => Date = () => new Date()): UploadStore {
  const live = new Map<string, "en" | "es">([
    [hashToken(DEMO_TOKENS.valid), "en"],
    [hashToken(DEMO_TOKENS.api), "en"],
    [hashToken(DEMO_TOKENS.spanish), "es"],
  ]);
  // DEMO_TOKENS.expired, .revoked and .usedUp are left out: they are dead links, the same answer as an unknown one.
  return {
    async resolveLink(tokenHash) {
      const language = live.get(tokenHash);
      if (!language) return null;
      return {
        linkId: `seed-${tokenHash.slice(0, 12)}`, officeId: DEMO_OFFICE.id, officeName: DEMO_OFFICE.name, officePhone: DEMO_OFFICE.phone,
        workItemId: DEMO_WORK_ITEM_ID, language, source: "client_link", awaitingConfirmation: false,
      };
    },
    async recordUse() {
      return true;
    },
    async startUpload(_linkId, meta, at = now()) {
      void meta;
      return { uploadId: "discarded", path: `${DEMO_OFFICE.id}/discarded`, expiresAt: transitExpiry(at) };
    },
    async putFile() {
      // Demo mode: the file was checked and is discarded here. Nothing is written anywhere.
    },
    async abortUpload() {},
    async checklist(workItemId) {
      return workItemId === DEMO_WORK_ITEM_ID ? demoChecklist(now().toISOString()) : [];
    },
    async officeBySlug(slug) {
      const o = OFFICES.find((x) => x.slug === slug);
      return o ? { ...o } : null;
    },
    async createNewClientRequest() {
      // The demo keeps no client details: the new link is the signed token itself (createDemoUploads().issue).
      return { requestId: "demo" };
    },
    async confirmNewClient() {
      throw new Error("no such request");
    },
    async mayRead() {
      return false;
    },
  };
}
