// The storage and database interface behind the client upload (AD-040). memory-store.ts implements it for tests and
// the demo; the lead implements it on Supabase (AD-041): upload_links, transit_records and the private bucket, written
// with the service role from server code only (supabase/migrations/0005_transit_uploads.sql).
//
// Rules every implementation keeps:
// - Links are found by the SHA-256 hash of their token (token.ts, hex). The raw token never reaches the store.
// - resolveLink returns null for an unknown, expired, revoked or used-up link alike. Nothing outside the store can
//   tell which, and nothing in the store says which (no different errors, no logs naming the case).
// - Files are written under `<office_id>/...` with an expiry of TRANSIT_MAX_DAYS.tax_document days at most.
// - The store keeps references, statuses and the encrypted file. It never logs a token, a hash, file bytes, a file
//   name or a client's details.
// - THE NEW-CLIENT RULE: a file sent through a new-client link (source "new_client_form") is held. Nothing reads it
//   (the reader, a preparer, a hand-off) until the office confirms that new client; mayRead() is the one gate, and
//   it says false for every held file. See also mayReadUpload() below, which an implementation can reuse.
import type { ChecklistItem, Language, UploadSource } from "@agency/core/contracts";
import type { z } from "zod";
import { TRANSIT_MAX_DAYS, UPLOAD_LINK_MAX_DAYS } from "@agency/core/contracts";
import type { AcceptedType } from "./filetype.ts";

/** The sources a client can send through. Front desk and staff uploads come in elsewhere. */
export type ClientUploadSource = Extract<z.infer<typeof UploadSource>, "client_link" | "new_client_form">;

export interface ResolvedLink {
  linkId: string;
  officeId: string;
  officeName: string;
  /** the agency's public phone (office settings `phone`), or null when it has none */
  officePhone: string | null;
  workItemId: string;
  language: Language;
  source: ClientUploadSource;
  /** true for a new-client link whose client the office has not confirmed yet */
  awaitingConfirmation: boolean;
}

export interface UploadMeta {
  /** The type the bytes really are (filetype.ts), not what the browser claimed. */
  mimeType: AcceptedType;
  bytes: number;
  /** As the client named it. May hold a name: keep it inside the transit record only, never in a log or a path. */
  fileName: string;
  language: Language;
  source: ClientUploadSource;
}

export interface StartedUpload {
  uploadId: string;
  /** `<office_id>/<random>.<ext>`: never the client's file name. */
  path: string;
  expiresAt: Date;
}

export interface PublicOffice {
  id: string;
  slug: string;
  name: string;
  /** the agency's public phone (office settings `phone`), or null when it has none */
  phone: string | null;
}

export interface NewClientInput {
  name: string;
  /** 10 digits */
  phone: string;
  email: string | null;
  language: Language;
}

export interface UploadStore {
  /** The link for this token hash, or null when it is unknown, expired, revoked or used up (indistinguishable). */
  resolveLink(tokenHash: string, now?: Date): Promise<ResolvedLink | null>;
  /** Claims one use of the link, atomically (uses < max_uses). false when it is used up or no longer works. */
  recordUse(linkId: string, now?: Date): Promise<boolean>;
  /** Reserves the transit record for one file and chooses its path under the link's office id. */
  startUpload(linkId: string, meta: UploadMeta, now?: Date): Promise<StartedUpload>;
  /** Writes the file bytes (encrypted at rest in the real store) at a path startUpload returned. */
  putFile(path: string, bytes: Uint8Array, opts: { contentType: AcceptedType; expiresAt: Date }): Promise<void>;
  /** Drops a reservation whose file could not be written. */
  abortUpload(uploadId: string): Promise<void>;
  /** The work item's checklist, for the client page: form types, issuers and statuses. Never amounts. */
  checklist(workItemId: string): Promise<ChecklistItem[]>;
  /** The office a public new-client page belongs to, or null. */
  officeBySlug(slug: string): Promise<PublicOffice | null>;
  /**
   * A pending new client for the office to confirm, with a link (by its token hash) the client uploads through.
   * Files sent through it are held until confirmNewClient (THE NEW-CLIENT RULE above).
   */
  createNewClientRequest(
    officeId: string,
    input: NewClientInput,
    link: { tokenHash: string; expiresAt: Date; maxUses: number },
  ): Promise<{ requestId: string }>;
  /** Office side (staff, later): confirms a new client, which releases the files held for them. */
  confirmNewClient(requestId: string): Promise<void>;
  /** The one gate before anything reads an uploaded file. false for a held file or one that does not exist. */
  mayRead(uploadId: string, now?: Date): Promise<boolean>;
}

/** How long a file may sit in transit, from contracts/work.ts. */
export const TAX_DOCUMENT_DAYS = TRANSIT_MAX_DAYS.tax_document;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** New-client links: shorter than a season link and capped in uses. */
export const NEW_CLIENT_LINK_DAYS = 30;
export const NEW_CLIENT_LINK_MAX_USES = 40;

export function transitExpiry(now: Date): Date {
  return new Date(now.getTime() + TAX_DOCUMENT_DAYS * DAY_MS);
}

/** The link facts that decide whether it still works (the columns of public.upload_links). */
export interface LinkState {
  createdAt: Date;
  expiresAt: Date;
  revoked: boolean;
  uses: number;
  maxUses: number;
}

/** One answer for every way a link can stop working. Also refuses a link that outlives UPLOAD_LINK_MAX_DAYS. */
export function linkWorks(l: LinkState, now: Date): boolean {
  return !l.revoked
    && l.uses < l.maxUses
    && now.getTime() < l.expiresAt.getTime()
    && l.expiresAt.getTime() <= l.createdAt.getTime() + UPLOAD_LINK_MAX_DAYS * DAY_MS;
}

/** THE NEW-CLIENT RULE as a function: a file may be read only when it is in transit and not held. */
export function mayReadUpload(u: { source: ClientUploadSource; expiresAt: Date }, clientConfirmed: boolean, now: Date): boolean {
  if (now.getTime() >= u.expiresAt.getTime()) return false;
  if (u.source === "new_client_form") return clientConfirmed;
  return true;
}

/** `<office_id>/<name>` with the same shape the transit_records.storage_path check allows. */
export function isTransitPath(path: string, officeId: string): boolean {
  return path.length <= 500
    && /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(path)
    && !path.includes("..")
    && path.split("/")[0] === officeId;
}
