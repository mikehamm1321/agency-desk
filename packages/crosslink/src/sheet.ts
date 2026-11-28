// The data sheet: every entry of a checked document in the order CrossLink asks for it, values as printed, tax ID
// numbers masked to the last four unless the caller asks to reveal them.
import { FORM_SPECS, type BoxKind } from "@agency/core";
import { entryOrderFor, expandOrder, type Entry, type EntryOrder } from "./entryOrder.ts";
import { digitsOf, firstLine, formatMoney, maskTin, scrubTins, splitAddress } from "./format.ts";
import type { HandoffDocument, RowFlag, Sheet, SheetRow, Value } from "./types.ts";

/** Text boxes that hold a tax ID number inside them: the SSA claim number is the beneficiary's SSN plus a letter. */
export const TIN_TEXT_KEYS: Partial<Record<HandoffDocument["formType"], readonly string[]>> = {
  "SSA-1099": ["claimNumber"],
};

const READER_FLAGS: readonly RowFlag[] = ["reads_disagree", "unreadable", "check_failed", "not_parsed"];

export interface SheetOptions {
  /** Full tax ID numbers on the sheet. Off unless the caller asks; a sheet with them must not be stored or emailed. */
  reveal?: boolean;
  /** A replacement entry order for this form (an office capture), checked before use. */
  order?: EntryOrder;
}

function kindAt(doc: HandoffDocument, e: Entry): BoxKind | null {
  const spec = FORM_SPECS[doc.formType];
  if (e.specKey) return spec.boxes.find((b) => b.key === e.specKey)?.kind ?? null;
  if (e.groupKey) return spec.groups.find((g) => g.key === e.groupKey)?.boxes.find((b) => b.key === e.key)?.kind ?? null;
  return null;
}

function rawAt(doc: HandoffDocument, e: Entry): Value {
  if (e.specKey) return doc.boxes[e.specKey] ?? null;
  if (e.groupKey && e.key !== undefined && e.row !== undefined) return doc.groups[e.groupKey]?.[e.row]?.[e.key] ?? null;
  return null;
}

function isTinEntry(doc: HandoffDocument, e: Entry): boolean {
  if (kindAt(doc, e) === "tin") return true;
  return e.specKey !== undefined && (TIN_TEXT_KEYS[doc.formType] ?? []).includes(e.specKey);
}

/** Every tax ID number in a document (full values), for masking text that repeats one. */
function tinsOf(doc: HandoffDocument): string[] {
  const spec = FORM_SPECS[doc.formType];
  const out: string[] = [];
  for (const b of spec.boxes) {
    const v = doc.boxes[b.key];
    if (b.kind === "tin" && typeof v === "string") out.push(v);
  }
  for (const g of spec.groups) {
    for (const row of doc.groups[g.key] ?? []) {
      for (const b of g.boxes) {
        const v = row[b.key];
        if (b.kind === "tin" && typeof v === "string") out.push(v);
      }
    }
  }
  return out.filter((t) => digitsOf(t).length >= 9);
}

function readerFlags(doc: HandoffDocument, path: string): RowFlag[] {
  const out = new Set<RowFlag>();
  for (const f of doc.flags?.[path] ?? []) if ((READER_FLAGS as readonly string[]).includes(f)) out.add(f as RowFlag);
  if (doc.unreadable?.includes(path)) out.add("unreadable");
  return [...out];
}

function formatValue(kind: BoxKind | null, raw: Value): { value: string; typed: string; parsed: boolean } {
  if (raw === null || raw === undefined) return { value: "", typed: "", parsed: true };
  if (typeof raw === "boolean") return raw ? { value: "X", typed: "X", parsed: true } : { value: "", typed: "", parsed: true };
  const text = raw.replace(/\r/g, "").trim();
  if (kind === "money") {
    const m = formatMoney(text);
    return m ? { ...m, parsed: true } : { value: text, typed: text, parsed: false };
  }
  if (kind === "checkbox") return { value: text, typed: text, parsed: false };
  return { value: text, typed: text, parsed: true };
}

/** The display name of a document's issuer: the caller's, else the first printed line of the issuer's box. */
export function issuerOf(doc: HandoffDocument): string | null {
  if (doc.issuer) return doc.issuer.trim();
  const b = doc.boxes;
  switch (doc.formType) {
    case "W-2": return firstLine(b.employerName as string | null);
    case "SSA-1099": return "Social Security Administration";
    case "ID": return null;
    default: return firstLine(b.issuerName as string | null);
  }
}

/** Builds the data sheet of one checked document. */
export function buildSheet(doc: HandoffDocument, options: SheetOptions = {}): Sheet {
  const spec = FORM_SPECS[doc.formType];
  if (!spec) throw new Error(`unknown form type ${String(doc.formType)}`);
  const order = entryOrderFor(doc.formType, options.order);
  const reveal = options.reveal === true;
  const tins = tinsOf(doc);
  const safe = (text: string) => (reveal ? text : scrubTins(text, tins));
  const splits = new Map<string, ReturnType<typeof splitAddress>>();

  const rows: SheetRow[] = expandOrder(order, doc.groups).map((e) => {
    const flags = e.fixed !== undefined ? [] : readerFlags(doc, e.path);
    const kind = kindAt(doc, e);
    const tin = isTinEntry(doc, e);
    let { value, typed, parsed } = e.fixed !== undefined
      ? { value: e.fixed, typed: e.fixed, parsed: true }
      : formatValue(kind, rawAt(doc, e));
    if (e.part && value !== "") {
      if (!splits.has(e.path)) splits.set(e.path, splitAddress(value));
      const parts = splits.get(e.path);
      if (parts) {
        value = parts[e.part];
        typed = value;
      } else {
        // No "City, ST ZIP" line: the whole box goes on its first line, marked for the preparer.
        parsed = false;
        value = e.part === "name" ? value : "";
        typed = value;
      }
    }
    if (!parsed && !flags.includes("not_parsed")) flags.push("not_parsed");
    if (tin && value !== "") {
      if (!reveal) value = maskTin(value);
      typed = reveal ? (kind === "tin" ? digitsOf(value) : value) : "";
    }
    if (!tin) {
      value = safe(value);
      typed = safe(typed);
    }
    if (kind === "money" && parsed) typed = value.replace(/,/g, "");
    return {
      path: e.path, ...(e.part ? { part: e.part } : {}),
      label: e.crosslinkLabel, box: e.box, value, typed,
      flagged: flags.length > 0, flags, mode: e.mode, ...(e.note ? { note: e.note } : {}),
      tin, labelFrom: e.labelFrom,
    };
  });

  const issuer = issuerOf(doc);
  return {
    formType: doc.formType,
    title: spec.title,
    issuerRole: spec.issuer,
    issuer: issuer === null ? null : safe(issuer),
    taxYear: doc.taxYear,
    corrected: doc.corrected,
    crosslinkForm: order.crosslinkForm,
    orderSource: order.source,
    orderPending: order.pending,
    ...(order.note ? { orderNote: order.note } : {}),
    revealed: reveal,
    checked: doc.checkedBy && doc.checkedAt ? { by: safe(doc.checkedBy), at: doc.checkedAt } : null,
    rows,
  };
}

/**
 * The full value of one tax ID field ("recipientTin", "coveredIndividuals.0.tin", SSA "claimNumber"), for a caller
 * that has a reason to show it (the preparer typing it in). Throws for a path that is not a tax ID field.
 */
export function revealTin(doc: HandoffDocument, path: string): string | null {
  const spec = FORM_SPECS[doc.formType];
  const parts = path.split(".");
  if (parts.length === 1) {
    const b = spec.boxes.find((x) => x.key === path);
    const isTin = b?.kind === "tin" || (TIN_TEXT_KEYS[doc.formType] ?? []).includes(path);
    if (!b || !isTin) throw new Error(`${path} is not a tax ID field on ${doc.formType}`);
    const v = doc.boxes[path];
    return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
  }
  const [gk, idx, key] = parts;
  const g = spec.groups.find((x) => x.key === gk);
  const b = g?.boxes.find((x) => x.key === key);
  if (parts.length !== 3 || !g || b?.kind !== "tin" || !/^\d+$/.test(idx ?? "")) throw new Error(`${path} is not a tax ID field on ${doc.formType}`);
  const v = doc.groups[g.key]?.[Number(idx)]?.[key as string];
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}
