// Server only. An in-memory TaxDeskStore over the sample season (seed.ts), until the lead's Supabase store exists
// (transit_records with an encrypted payload, transit_payload, delete_transit, work_items). It keeps the database's
// rules: values and files only for owner and preparer, every opening and reveal logged without values, checked_by
// and checked_at stamped by the store, and a hand-off deletes the record and its file.
//
// Demo mode keeps no state in memory (serverless instances do not share it): every request builds the season afresh
// from the seed and replays the browser's changes on it (demo-changes.ts, session.ts storeFor). Each change made
// here is added to `changes` for that cookie, and an image address is signed (no table of addresses to lose).
import { timingSafeEqual } from "node:crypto";
import type { StaffRole } from "@agency/core/contracts";
import type { ChecklistItem, TaxDocumentView } from "@agency/core/contracts";
import { archiveFileName, issuerOf } from "@agency/crosslink";
import { evaluate, READER_ONLY, valueKey, type Resolution } from "./evaluate.ts";
import { emptyValues, parsePath, takesBoolean, valueAt, withValue, type DocValues, type FormKey, type Value } from "./fields.ts";
import { demoSigner } from "../upload/demo-sign.ts";
import type { DemoChange } from "./demo-changes.ts";
import { canOpenValues, requireValues } from "./guard.ts";
import { stillMissing } from "./missing.ts";
import { loadChecks, type CheckFn } from "./reader.ts";
import { readSeeds, SEED_CLIENTS, SEED_DOCUMENTS, SEED_OFFICE, type SeedClient, type SeedRead } from "./seed.ts";
import { splitName } from "./names.ts";
import {
  TaxDeskError, type Actor, type ClientRef, type DocumentDetail, type FieldChange, type FieldFlag, type HandoffResult,
  type HandoffRoute, type HandoffSource, type MissingRow, type TaxDeskStore, type TodayRow,
} from "./types.ts";

/** What the desk did, for the activity log: ids, paths and actions only, never a value. */
export interface ActivityEntry {
  at: string;
  staffId: string;
  action: "transit.opened" | "image.served" | "tin.revealed" | "form_type.set" | "field.confirmed" | "field.corrected" | "document.checked" | "transit.deleted";
  documentId: string;
  path?: string;
  route?: HandoffRoute;
}

interface TransitDoc {
  id: string;
  clientId: string;
  checklistItemId: string;
  createdAt: string;
  source: TaxDocumentView["source"];
  taxYear: number;
  /** The reader declined: the preparer enters it by hand. Stays true after checking. */
  manual: boolean;
  manualReason: string | null;
  status: "needs_check" | "manual" | "checked";
  formType: FormKey | null;
  values: DocValues | null;
  readerFlags: Record<string, FieldFlag[]>;
  resolutions: Record<string, Resolution>;
  file: { bytes: Uint8Array; mimeType: string };
  checkedBy: string | null;
  checkedByName: string | null;
  checkedAt: string | null;
}

interface Client {
  ref: ClientRef;
  checklist: ChecklistItem[];
  lastSeason: SeedClient["lastSeason"];
  link: { sentAt: string; uses: number } | null;
  archived: string[];
}

export interface MockOptions {
  now?: () => Date;
  /** How long an image address works. Default 5 minutes. */
  imageTtlMs?: number;
}

const SEASON_YEAR = 2026;
const MAX_CHANGES = 50;
const MAX_TEXT = 300;

export class MockTaxDeskStore implements TaxDeskStore {
  readonly activity: ActivityEntry[] = [];
  private readonly docs = new Map<string, TransitDoc>();
  private readonly clients = new Map<string, Client>();
  /** What was changed on this store since the seed, in order: the demo's changes cookie (demo-changes.ts). */
  readonly changes: DemoChange[] = [];
  /** While a change is replayed: its own time, so stamps come out as they did the first time. */
  private replayAt: Date | null = null;
  private readonly now: () => Date;
  private readonly ttl: number;
  private readonly check: CheckFn;

  constructor(seeds: Map<string, SeedRead>, check: CheckFn, options: MockOptions = {}) {
    this.check = check;
    this.now = options.now ?? (() => new Date());
    this.ttl = options.imageTtlMs ?? 5 * 60_000;
    const t0 = this.now().getTime();
    const iso = (minutesAgo: number) => new Date(t0 - minutesAgo * 60_000).toISOString();
    for (const c of SEED_CLIENTS) {
      this.clients.set(c.id, {
        ref: { id: c.id, label: c.label, language: c.language },
        checklist: c.checklist.map((x) => ({ ...x, updatedAt: iso(60 * 24) })),
        lastSeason: c.lastSeason,
        link: c.link ? { sentAt: iso(c.link.daysAgo * 24 * 60), uses: c.link.uses } : null,
        archived: [],
      });
    }
    for (const s of SEED_DOCUMENTS) {
      const read = seeds.get(s.file);
      if (!read) throw new Error("seed document not read");
      const d = read.result.documents[0];
      const formType = d?.formType ?? null;
      const manual = !d || d.status === "manual";
      const values: DocValues | null = d?.values ? structuredClone(d.values) : formType ? emptyValues(formType) : null;
      const readerFlags: Record<string, FieldFlag[]> = {};
      for (const [path, list] of Object.entries(d?.flags ?? {})) {
        const kept = list.filter((f) => READER_ONLY.includes(f));
        if (kept.length) readerFlags[path] = kept;
      }
      const year = Number(values?.taxYear);
      this.docs.set(s.id, {
        id: s.id, clientId: s.clientId, checklistItemId: s.checklistItemId, createdAt: iso(s.minutesAgo), source: s.source,
        taxYear: Number.isInteger(year) && year >= 2020 && year <= 2100 ? year : SEASON_YEAR,
        manual, manualReason: manual ? (d?.reason ?? read.result.reason ?? "manual") : null,
        status: manual ? "manual" : "needs_check", formType, values, readerFlags, resolutions: {},
        file: { bytes: read.bytes, mimeType: read.mimeType }, checkedBy: null, checkedByName: null, checkedAt: null,
      });
    }
  }

  private stamp(): string {
    return (this.replayAt ?? this.now()).toISOString();
  }

  private record(change: DemoChange) {
    this.changes.push(change);
  }

  private at(): number {
    return (this.replayAt ?? this.now()).getTime();
  }

  /**
   * Replays changes made earlier (by this browser, on any instance) on the fresh season. Each one runs through the
   * same checks as the first time, as the role that made it; one that no longer applies is dropped. The openings
   * this causes are not logged: only what the visitor does now is.
   */
  async replay(changes: DemoChange[], actorFor: (role: StaffRole) => Actor): Promise<void> {
    for (const c of changes) {
      this.replayAt = new Date(c.at);
      const actor = actorFor(c.role);
      try {
        if (c.kind === "form_type") await this.chooseFormType(actor, c.doc, c.formType);
        else if (c.kind === "corrections") await this.saveCorrections(actor, c.doc, c.changes);
        else if (c.kind === "checked") await this.markChecked(actor, c.doc);
        else if (c.kind === "handoff") await this.handOff(actor, c.doc, c.route);
      } catch {
        // A change that does not apply any more (or a malformed one) is left out.
      } finally {
        this.replayAt = null;
      }
    }
    this.activity.length = 0;
  }

  /** A signed image address: the document's place in the seed, its expiry and a mac bound to the staff member. */
  private imageToken(d: TransitDoc, actor: Actor, expires: number): string {
    const head = Buffer.alloc(7);
    head[0] = SEED_DOCUMENTS.findIndex((s) => s.id === d.id);
    head.writeUIntBE(expires, 1, 6);
    return Buffer.concat([head, imageMac(head, actor.staffId)]).toString("hex");
  }

  private log(actor: Actor, action: ActivityEntry["action"], documentId: string, extra: { path?: string; route?: HandoffRoute } = {}) {
    this.activity.push({ at: this.stamp(), staffId: actor.staffId, action, documentId, ...extra });
  }

  private doc(id: string): TransitDoc {
    const d = typeof id === "string" ? this.docs.get(id) : undefined;
    if (!d) throw new TaxDeskError("not_found");
    return d;
  }

  private client(id: string): Client {
    const c = this.clients.get(id);
    if (!c) throw new TaxDeskError("not_found");
    return c;
  }

  private evaluated(d: TransitDoc) {
    return d.values ? evaluate(d.values, d.readerFlags, d.resolutions, this.check) : null;
  }

  private viewOf(d: TransitDoc, withValues: boolean): TaxDocumentView {
    const ev = this.evaluated(d);
    return {
      id: d.id, office: SEED_OFFICE.slug, clientId: d.clientId, taxYear: d.taxYear, formType: d.formType, status: d.status,
      source: d.source,
      // The issuer comes from the payload, and so do the last fours shown beside a value: neither leaves for other roles.
      issuer: withValues && d.values ? issuerOf(d.values) : null,
      tinLast4: withValues && ev ? ev.tinLast4 : {},
      flags: ev?.flags ?? {},
      checkedBy: d.checkedBy, checkedAt: d.checkedAt, handoff: null, createdAt: d.createdAt,
    };
  }

  private row(d: TransitDoc, actor: Actor): TodayRow {
    return { view: this.viewOf(d, canOpenValues(actor.role)), client: { ...this.client(d.clientId).ref }, openFlags: this.evaluated(d)?.openCount ?? 0 };
  }

  async today(actor: Actor): Promise<TodayRow[]> {
    return [...this.docs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((d) => this.row(d, actor));
  }

  async missing(actor: Actor): Promise<MissingRow[]> {
    void actor;
    const out: MissingRow[] = [];
    for (const c of this.clients.values()) {
      const missing = stillMissing(c.checklist, c.lastSeason);
      const linkUnused = c.link !== null && c.link.uses === 0;
      if (missing.length === 0 && !linkUnused) continue;
      out.push({ client: { ...c.ref }, missing, link: c.link ? { ...c.link } : null, linkUnused });
    }
    return out;
  }

  async status(actor: Actor, id: string): Promise<TodayRow | null> {
    const d = this.docs.get(id);
    return d ? this.row(d, actor) : null;
  }

  async checklist(actor: Actor, clientId: string): Promise<ChecklistItem[]> {
    void actor;
    return structuredClone(this.client(clientId).checklist);
  }

  private detail(d: TransitDoc, actor: Actor): DocumentDetail {
    const ev = this.evaluated(d);
    const expires = this.now().getTime() + this.ttl;
    const token = this.imageToken(d, actor, expires);
    const c = this.client(d.clientId);
    let archiveName: string | null = null;
    if (d.status === "checked" && d.values) {
      const name = splitName(c.ref.label);
      archiveName = archiveFileName({ ...name, formType: d.values.formType, issuer: issuerOf(d.values), taxYear: d.values.taxYear }, c.archived);
    }
    return {
      view: this.viewOf(d, true), client: { ...c.ref }, fields: ev?.fields ?? null, openCount: ev?.openCount ?? 0,
      manualReason: d.manualReason,
      image: { url: `/desk/tax/api/image/${token}`, mimeType: d.file.mimeType, expiresAt: new Date(expires).toISOString() },
      checklist: structuredClone(c.checklist), checkedByName: d.checkedByName, archiveName,
    };
  }

  async document(actor: Actor, id: string): Promise<DocumentDetail | null> {
    requireValues(actor);
    const d = this.docs.get(id);
    if (!d) return null;
    this.log(actor, "transit.opened", d.id);
    return this.detail(d, actor);
  }

  async image(actor: Actor, token: string): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
    requireValues(actor);
    if (typeof token !== "string" || !/^[0-9a-f]{48}$/.test(token)) return null;
    const raw = Buffer.from(token, "hex");
    const head = raw.subarray(0, 7);
    if (!timingSafeEqual(raw.subarray(7), imageMac(head, actor.staffId))) return null;
    if (head.readUIntBE(1, 6) <= this.now().getTime()) return null;
    const seed = SEED_DOCUMENTS[head[0]!];
    const d = seed ? this.docs.get(seed.id) : undefined;
    if (!d) return null;
    this.log(actor, "image.served", d.id);
    return { bytes: d.file.bytes, mimeType: d.file.mimeType };
  }

  async revealTin(actor: Actor, id: string, path: string): Promise<string | null> {
    requireValues(actor);
    const d = this.doc(id);
    if (!d.values) throw new TaxDeskError("form_type_needed");
    const info = parsePath(d.values, path);
    if (!info || info.kind !== "tin") throw new TaxDeskError("bad_path");
    const v = valueAt(d.values, path);
    this.log(actor, "tin.revealed", d.id, { path });
    return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
  }

  async chooseFormType(actor: Actor, id: string, formType: FormKey): Promise<DocumentDetail> {
    requireValues(actor);
    const d = this.doc(id);
    const untouched = d.values === null || Object.keys(d.resolutions).length === 0 && valueKey(d.values) === valueKey(emptyValues(d.values.formType));
    if (d.status !== "manual" || !untouched) throw new TaxDeskError("wrong_status");
    d.formType = formType;
    d.values = emptyValues(formType);
    d.readerFlags = {};
    this.log(actor, "form_type.set", d.id);
    this.record({ kind: "form_type", doc: d.id, role: actor.role, at: this.at(), formType });
    return this.detail(d, actor);
  }

  async saveCorrections(actor: Actor, id: string, changes: FieldChange[]): Promise<DocumentDetail> {
    requireValues(actor);
    const d = this.doc(id);
    if (!d.values) throw new TaxDeskError("form_type_needed");
    if (!Array.isArray(changes) || changes.length === 0 || changes.length > MAX_CHANGES) throw new TaxDeskError("bad_request");
    // Apply to a copy: one bad change refuses the whole save.
    let values = d.values;
    const resolutions = { ...d.resolutions };
    const logs: { action: ActivityEntry["action"]; path: string }[] = [];
    for (const change of changes) {
      const path = change?.path;
      const info = typeof path === "string" ? parsePath(values, path) : null;
      if (!info) throw new TaxDeskError("bad_path");
      if ("confirm" in change) {
        if (change.confirm !== true) throw new TaxDeskError("bad_request");
        const ev = evaluate(values, d.readerFlags, resolutions, this.check).fields.find((f) => f.path === path);
        if (!ev || ev.flags.length === 0) throw new TaxDeskError("nothing_to_confirm");
        const checks = [...ev.open, ...ev.resolved].map((r) => r.check).filter((c): c is string => typeof c === "string");
        resolutions[path] = { how: "confirmed", value: valueKey(valueAt(values, path)), checks, by: actor.staffId, at: this.stamp() };
        logs.push({ action: "field.confirmed", path });
      } else {
        if (info.kind === "group") throw new TaxDeskError("bad_path");
        const value = cleanValue(change.value, takesBoolean(info.kind));
        values = withValue(values, path, value);
        resolutions[path] = { how: "corrected", value: valueKey(valueAt(values, path)), checks: [], by: actor.staffId, at: this.stamp() };
        logs.push({ action: "field.corrected", path });
      }
    }
    d.values = values;
    d.resolutions = resolutions;
    if (values.taxYear && /^\d{4}$/.test(values.taxYear)) {
      const y = Number(values.taxYear);
      if (y >= 2020 && y <= 2100) d.taxYear = y;
    }
    // A change after the check sends it back to its check (the database clears checked_by and checked_at the same way).
    if (d.status === "checked") {
      d.status = d.manual ? "manual" : "needs_check";
      d.checkedBy = d.checkedByName = d.checkedAt = null;
      this.setChecklist(d, "received");
    }
    for (const l of logs) this.log(actor, l.action, d.id, { path: l.path });
    // Demo mode only: a corrected value goes into the browser's signed changes cookie (sample data; demo-changes.ts).
    this.record({ kind: "corrections", doc: d.id, role: actor.role, at: this.at(), changes: changes.map((c) => ("confirm" in c ? { path: c.path, confirm: true as const } : { path: c.path, value: c.value })) });
    return this.detail(d, actor);
  }

  async markChecked(actor: Actor, id: string): Promise<DocumentDetail> {
    requireValues(actor);
    const d = this.doc(id);
    if (d.status === "checked") return this.detail(d, actor);
    if (!d.values) throw new TaxDeskError("form_type_needed");
    const ev = evaluate(d.values, d.readerFlags, d.resolutions, this.check);
    if (ev.openCount > 0) throw new TaxDeskError("unresolved_flags");
    d.status = "checked";
    d.checkedBy = actor.staffId;
    d.checkedByName = actor.name;
    d.checkedAt = this.stamp();
    this.setChecklist(d, "checked");
    this.log(actor, "document.checked", d.id);
    this.record({ kind: "checked", doc: d.id, role: actor.role, at: this.at() });
    return this.detail(d, actor);
  }

  async handoffSource(actor: Actor, id: string): Promise<HandoffSource> {
    requireValues(actor);
    const d = this.doc(id);
    if (d.status !== "checked" || !d.values || !d.checkedAt || !d.checkedByName) throw new TaxDeskError("wrong_status");
    const ev = evaluate(d.values, d.readerFlags, d.resolutions, this.check);
    return {
      formType: d.values.formType, values: structuredClone(d.values), flags: ev.flags, client: { ...this.client(d.clientId).ref },
      office: { ...SEED_OFFICE }, issuer: issuerOf(d.values), checkedByName: d.checkedByName, checkedAt: d.checkedAt,
    };
  }

  async handOff(actor: Actor, id: string, route: HandoffRoute): Promise<HandoffResult> {
    requireValues(actor);
    const d = this.doc(id);
    if (d.status !== "checked" || !d.values) throw new TaxDeskError("wrong_status");
    const c = this.client(d.clientId);
    const name = splitName(c.ref.label);
    c.archived.push(archiveFileName({ ...name, formType: d.values.formType, issuer: issuerOf(d.values), taxYear: d.values.taxYear }, c.archived));
    const item = this.setChecklist(d, "handed_off");
    // delete_transit: the record, its values and its file go; image addresses stop working.
    this.docs.delete(d.id);
    this.log(actor, "transit.deleted", d.id, { route });
    this.record({ kind: "handoff", doc: d.id, role: actor.role, at: this.at(), route });
    return { checklistItem: item ? { ...item } : null, checklist: structuredClone(c.checklist), client: { ...c.ref } };
  }

  private setChecklist(d: TransitDoc, status: ChecklistItem["status"]): ChecklistItem | null {
    const item = this.client(d.clientId).checklist.find((x) => x.id === d.checklistItemId);
    if (!item) return null;
    item.status = status;
    item.updatedAt = this.stamp();
    return item;
  }

  /** Test hook: whether a document is still in transit (its record and file). */
  has(id: string): boolean {
    return this.docs.has(id);
  }
}

/** A typed value: true or false for checkboxes, else text (at most 300 characters, no control characters) or blank. */
function cleanValue(v: unknown, boolean: boolean): Value {
  if (boolean) {
    if (typeof v !== "boolean") throw new TaxDeskError("bad_value");
    return v;
  }
  if (v === null) return null;
  if (typeof v !== "string" || v.length > MAX_TEXT || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(v)) throw new TaxDeskError("bad_value");
  const t = v.replace(/\r\n?/g, "\n").trim();
  return t === "" ? null : t;
}

/** The mac of an image address: signed in demo mode only (demoSigner refuses anywhere else), tied to one staff member. */
function imageMac(head: Uint8Array, staffId: string): Buffer {
  return demoSigner().mac("tax-desk-image/v1", Buffer.concat([head, Buffer.from(staffId, "utf8")]), 17);
}

// The seed reads are done once per process (they are the same everywhere); each store is a fresh copy of the season.
const KEY = Symbol.for("agency-desk.tax-desk.mock.v2");
interface Shared {
  seeds: Promise<{ seeds: Map<string, SeedRead>; check: CheckFn }> | null;
}

function shared(): Shared {
  const g = globalThis as unknown as Record<symbol, Shared | undefined>;
  return (g[KEY] ??= { seeds: null });
}

export async function createMockTaxDeskStore(options: MockOptions = {}): Promise<MockTaxDeskStore> {
  const s = shared();
  s.seeds ??= Promise.all([readSeeds(), loadChecks()]).then(([seeds, check]) => ({ seeds, check })).catch((e: unknown) => {
    s.seeds = null;
    throw e;
  });
  const { seeds, check } = await s.seeds;
  return new MockTaxDeskStore(seeds, check, options);
}
