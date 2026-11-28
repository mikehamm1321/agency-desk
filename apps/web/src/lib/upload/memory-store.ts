// In-memory UploadStore for the tests and the demo. Same rules as the real store (store.ts): links by token hash
// only, one answer for every dead link, files under the office id with an expiry, held files for new clients.
// Nothing here logs anything.
import { randomUUID } from "node:crypto";
import type { ChecklistItem, Language } from "@agency/core/contracts";
import { UPLOAD_LINK_MAX_DAYS } from "@agency/core/contracts";
import { DEMO_OFFICE, DEMO_TOKENS, DEMO_WORK_ITEM_ID, demoChecklist } from "./demo-data.ts";
import { EXTENSION, type AcceptedType } from "./filetype.ts";
import {
  DAY_MS, TAX_DOCUMENT_DAYS, isTransitPath, linkWorks, mayReadUpload, transitExpiry,
  type ClientUploadSource, type LinkState, type NewClientInput, type PublicOffice, type StartedUpload,
  type UploadMeta, type UploadStore,
} from "./store.ts";
import { hashToken } from "./token.ts";

interface LinkRow extends LinkState {
  id: string;
  officeId: string;
  workItemId: string;
  tokenHash: string;
  language: Language;
  source: ClientUploadSource;
  requestId: string | null;
}

interface UploadRow {
  id: string;
  linkId: string;
  officeId: string;
  workItemId: string;
  path: string;
  meta: UploadMeta;
  createdAt: Date;
  expiresAt: Date;
  written: boolean;
}

interface FileRow {
  bytes: Uint8Array;
  contentType: AcceptedType;
  expiresAt: Date;
}

interface RequestRow {
  id: string;
  officeId: string;
  workItemId: string;
  input: NewClientInput;
  confirmed: boolean;
  createdAt: Date;
}

export interface MemoryUploadStore extends UploadStore {
  /** Adds a link by token hash (tests and the demo). */
  addLink(l: {
    tokenHash: string; officeId?: string; workItemId?: string; language?: Language; createdAt?: Date; expiresAt?: Date;
    revoked?: boolean; uses?: number; maxUses?: number;
  }): string;
  revoke(linkId: string): void;
  /** Deletes files and records past their expiry; returns the paths removed. */
  purgeExpired(now?: Date): string[];
  /** What a test may look at: never the raw tokens, which the store does not have. */
  inspect(): {
    uploads: Array<{ id: string; path: string; officeId: string; source: ClientUploadSource; expiresAt: Date; written: boolean; mimeType: AcceptedType; bytes: number }>;
    files: Map<string, FileRow>;
    linkHashes: string[];
    uses: Record<string, number>;
    requests: Array<{ id: string; officeId: string; confirmed: boolean }>;
  };
}

export function createMemoryStore(opts: { seedDemo?: boolean; now?: () => Date } = {}): MemoryUploadStore {
  const clock = opts.now ?? (() => new Date());
  const offices = new Map<string, PublicOffice>([[DEMO_OFFICE.id, { ...DEMO_OFFICE }]]);
  const checklists = new Map<string, ChecklistItem[]>();
  const links = new Map<string, LinkRow>();
  const byHash = new Map<string, string>();
  const uploads = new Map<string, UploadRow>();
  const files = new Map<string, FileRow>();
  const requests = new Map<string, RequestRow>();

  function addLink(l: Parameters<MemoryUploadStore["addLink"]>[0], source: ClientUploadSource = "client_link", requestId: string | null = null): string {
    const createdAt = l.createdAt ?? clock();
    const row: LinkRow = {
      id: randomUUID(),
      officeId: l.officeId ?? DEMO_OFFICE.id,
      workItemId: l.workItemId ?? DEMO_WORK_ITEM_ID,
      tokenHash: l.tokenHash,
      language: l.language ?? "en",
      createdAt,
      expiresAt: l.expiresAt ?? new Date(createdAt.getTime() + UPLOAD_LINK_MAX_DAYS * DAY_MS),
      revoked: l.revoked ?? false,
      uses: l.uses ?? 0,
      maxUses: l.maxUses ?? 50,
      source,
      requestId,
    };
    if (byHash.has(row.tokenHash)) throw new Error("duplicate link");
    links.set(row.id, row);
    byHash.set(row.tokenHash, row.id);
    return row.id;
  }

  if (opts.seedDemo) {
    const t0 = clock();
    checklists.set(DEMO_WORK_ITEM_ID, demoChecklist(t0.toISOString()));
    const ago = (days: number) => new Date(t0.getTime() - days * DAY_MS);
    addLink({ tokenHash: hashToken(DEMO_TOKENS.valid), maxUses: 500 });
    addLink({ tokenHash: hashToken(DEMO_TOKENS.api), maxUses: 500 });
    addLink({ tokenHash: hashToken(DEMO_TOKENS.spanish), language: "es", maxUses: 500 });
    addLink({ tokenHash: hashToken(DEMO_TOKENS.expired), createdAt: ago(121), expiresAt: ago(1) });
    addLink({ tokenHash: hashToken(DEMO_TOKENS.revoked), revoked: true });
    addLink({ tokenHash: hashToken(DEMO_TOKENS.usedUp), uses: 3, maxUses: 3 });
  }

  const live = (linkId: string, now: Date): LinkRow | null => {
    const l = links.get(linkId);
    return l && linkWorks(l, now) ? l : null;
  };
  const confirmed = (l: LinkRow) => l.source !== "new_client_form" || (l.requestId !== null && requests.get(l.requestId)?.confirmed === true);

  const store: MemoryUploadStore = {
    async resolveLink(tokenHash, now = clock()) {
      const id = byHash.get(tokenHash);
      const l = id ? live(id, now) : null;
      if (!l) return null;
      const office = offices.get(l.officeId);
      if (!office) return null;
      return {
        linkId: l.id, officeId: l.officeId, officeName: office.name, officePhone: office.phone, workItemId: l.workItemId, language: l.language,
        source: l.source, awaitingConfirmation: !confirmed(l),
      };
    },

    async recordUse(linkId, now = clock()) {
      const l = live(linkId, now);
      if (!l) return false;
      l.uses += 1;
      return true;
    },

    async startUpload(linkId, meta, now = clock()): Promise<StartedUpload> {
      const l = links.get(linkId);
      if (!l) throw new Error("no such link");
      const id = randomUUID();
      const path = `${l.officeId}/${id}.${EXTENSION[meta.mimeType]}`;
      const row: UploadRow = {
        id, linkId, officeId: l.officeId, workItemId: l.workItemId, path, meta: { ...meta, source: l.source },
        createdAt: now, expiresAt: transitExpiry(now), written: false,
      };
      uploads.set(id, row);
      return { uploadId: id, path, expiresAt: row.expiresAt };
    },

    async putFile(path, bytes, { contentType, expiresAt }) {
      const row = [...uploads.values()].find((u) => u.path === path && !u.written);
      if (!row || !isTransitPath(path, row.officeId)) throw new Error("no reservation for this path");
      if (expiresAt.getTime() > row.createdAt.getTime() + TAX_DOCUMENT_DAYS * DAY_MS) throw new Error("expiry too far out");
      files.set(path, { bytes: bytes.slice(), contentType, expiresAt });
      row.written = true;
    },

    async abortUpload(uploadId) {
      const row = uploads.get(uploadId);
      if (!row) return;
      files.delete(row.path);
      uploads.delete(uploadId);
    },

    async checklist(workItemId) {
      return (checklists.get(workItemId) ?? []).map((c) => ({ ...c }));
    },

    async officeBySlug(slug) {
      for (const o of offices.values()) if (o.slug === slug) return { ...o };
      return null;
    },

    async createNewClientRequest(officeId, input, link) {
      if (!offices.has(officeId)) throw new Error("no such office");
      const id = randomUUID();
      const workItemId = randomUUID();
      const now = clock();
      requests.set(id, { id, officeId, workItemId, input: { ...input }, confirmed: false, createdAt: now });
      checklists.set(workItemId, []);
      addLink({ tokenHash: link.tokenHash, officeId, workItemId, language: input.language, createdAt: now, expiresAt: link.expiresAt, maxUses: link.maxUses }, "new_client_form", id);
      return { requestId: id };
    },

    async confirmNewClient(requestId) {
      const r = requests.get(requestId);
      if (!r) throw new Error("no such request");
      r.confirmed = true;
    },

    async mayRead(uploadId, now = clock()) {
      const u = uploads.get(uploadId);
      if (!u || !u.written) return false;
      const l = links.get(u.linkId);
      if (!l) return false;
      return mayReadUpload({ source: u.meta.source, expiresAt: u.expiresAt }, confirmed(l), now);
    },

    addLink: (l) => addLink(l),

    revoke(linkId) {
      const l = links.get(linkId);
      if (l) l.revoked = true;
    },

    purgeExpired(now = clock()) {
      const gone: string[] = [];
      for (const u of uploads.values()) {
        if (u.expiresAt.getTime() <= now.getTime()) {
          files.delete(u.path);
          uploads.delete(u.id);
          gone.push(u.path);
        }
      }
      return gone;
    },

    inspect() {
      return {
        uploads: [...uploads.values()].map((u) => ({
          id: u.id, path: u.path, officeId: u.officeId, source: u.meta.source, expiresAt: u.expiresAt, written: u.written,
          mimeType: u.meta.mimeType, bytes: u.meta.bytes,
        })),
        files,
        linkHashes: [...byHash.keys()],
        uses: Object.fromEntries([...links.values()].map((l) => [l.id, l.uses])),
        requests: [...requests.values()].map((r) => ({ id: r.id, officeId: r.officeId, confirmed: r.confirmed })),
      };
    },
  };
  return store;
}
