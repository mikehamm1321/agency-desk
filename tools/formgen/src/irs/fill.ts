// Fills the official IRS form fields with pdf-lib and flattens them, so the printed text sits exactly where the
// IRS put each box.
import { PDFCheckBox, PDFDocument, PDFTextField, StandardFonts, type PDFField, type PDFPage } from "pdf-lib";
import type { Party } from "../fake.ts";
import { cityLine, partyText, streetLine, type Draft, type ReadType, type Row } from "../types.ts";
import { FORM_MAPS, type FormMap, type PartyPart, type Placement } from "./maps.ts";
import { templateBytes } from "./templates.ts";

export type Rect = [number, number, number, number]; // x0, y0, x1, y1 in PDF points

export interface Written {
  ref: string;
  /** "box:<key>", "group:<group>.<row>.<key>", "year" or "corrected". */
  source: string;
}

export interface FilledPage {
  doc: PDFDocument;
  pageIndex: number;
  written: Written[];
  /** Rectangles of the fields that received a value (filled boxes the photo crop must keep). */
  filled: Rect[];
}

/** Canonical ref of a field: f<N>, c<N>, or =<last segment>. */
export function refOf(fullName: string): string {
  const last = fullName.split(".").pop() ?? fullName;
  const f = /^f\d+_0*(\d+)\[0\]$/.exec(last);
  if (f) return `f${f[1]}`;
  const c = /^c\d+_0*(\d+)\[0\]$/.exec(last);
  if (c) return `c${c[1]}`;
  return `=${last}`;
}

export function fieldsOnPage(doc: PDFDocument, page: PDFPage): Map<string, PDFField> {
  const out = new Map<string, PDFField>();
  for (const field of doc.getForm().getFields()) {
    const widgets = field.acroField.getWidgets();
    if (!widgets.some((w) => w.P() === page.ref)) continue;
    const ref = refOf(field.getName());
    if (out.has(ref)) throw new Error(`two fields resolve to ${ref} on one page`);
    out.set(ref, field);
  }
  return out;
}

function partyPart(p: Party, part: PartyPart, withPhone: boolean): string {
  switch (part) {
    case "name": return p.name;
    case "street": return p.street;
    case "unit": return p.unit;
    case "streetLine": return streetLine(p);
    case "city": return p.city;
    case "state": return p.state;
    case "country": return p.country ?? "";
    case "zip": return p.zip;
    case "cityLine": return cityLine(p);
    case "phone": return withPhone ? p.phone : "";
    case "block": return partyText(p, withPhone);
  }
}

/** Text and checkbox values per field ref for one draft on one map. Several values for one ref are joined. */
export function plan(draft: Draft, map: FormMap): { texts: Map<string, { parts: string[]; sep: string }>; checks: Set<string>; written: Written[] } {
  const texts = new Map<string, { parts: string[]; sep: string }>();
  const checks = new Set<string>();
  const written: Written[] = [];
  const put = (ref: string, text: string, source: string, sep: string) => {
    if (!text) return;
    const cur = texts.get(ref) ?? { parts: [], sep };
    cur.parts.push(text);
    texts.set(ref, cur);
    written.push({ ref, source });
  };
  const place = (pl: Placement, value: unknown, source: string, key: string) => {
    if (value == null || value === false) return;
    switch (pl.kind) {
      case "text":
        if (typeof value !== "string") throw new Error(`${source}: text box got ${typeof value}`);
        put(pl.ref, value, source, " ");
        return;
      case "check":
        if (value !== true) throw new Error(`${source}: checkbox got ${typeof value}`);
        checks.add(pl.ref);
        written.push({ ref: pl.ref, source });
        return;
      case "party": {
        const p = draft.parties[key];
        if (!p) throw new Error(`${source}: no party for ${key}`);
        for (const [part, ref] of Object.entries(pl.refs) as Array<[PartyPart, string]>) put(ref, partyPart(p, part, !!p.phone), source, "\n");
        return;
      }
      case "name": {
        const n = draft.names[key];
        if (!n) throw new Error(`${source}: no name for ${key}`);
        put(pl.refs.first, [n.first, n.middle].filter(Boolean).join(" "), source, " ");
        put(pl.refs.last, n.last, source, " ");
        put(pl.refs.suffix, n.suffix, source, " ");
        return;
      }
      case "none":
        throw new Error(`${source} has a value but no box on this form revision (${pl.reason})`);
      case "row":
        return;
    }
  };
  const read = draft.read;
  for (const [key, value] of Object.entries(read.boxes)) {
    const pl = map.boxes[key];
    if (!pl) throw new Error(`${map.type}: no placement for box ${key}`);
    place(pl, value, `box:${key}`, key);
  }
  for (const [gkey, rowsOf] of Object.entries(read.groups) as Array<[string, Row[]]>) {
    const gm = map.groups[gkey];
    if (!gm) throw new Error(`${map.type}: no placement for group ${gkey}`);
    if (gm.joined) {
      const [a, b] = gm.joined.columns;
      rowsOf.forEach((r, i) => put(gm.joined!.ref, [r[a], r[b]].filter((x) => typeof x === "string" && x).join(" "), `group:${gkey}.${i}`, "\n"));
      continue;
    }
    const slots = gm.rows ?? [];
    if (gkey === "months") {
      // 1095-A: a row's place is fixed by its month (row 13 is the annual total).
      rowsOf.forEach((r) => {
        const slot = slots[Number(r.month) - 1];
        if (!slot) throw new Error(`1095-A month ${String(r.month)} has no row`);
        for (const [k, v] of Object.entries(r)) place(slot[k] as Placement, v, `group:${gkey}.${String(r.month)}.${k}`, k);
      });
      continue;
    }
    if (rowsOf.length > slots.length) throw new Error(`${map.type}.${gkey}: ${rowsOf.length} rows, form has ${slots.length}`);
    rowsOf.forEach((r, i) => {
      for (const [k, v] of Object.entries(r)) {
        const pl = slots[i]?.[k];
        if (!pl) throw new Error(`${map.type}.${gkey}: no placement for ${k}`);
        place(pl, v, `group:${gkey}.${i}.${k}`, k);
      }
    });
  }
  if (map.year && read.taxYear) put(map.year, read.taxYear, "year", " ");
  if (read.corrected) {
    if (!map.corrected) throw new Error(`${map.type} has no corrected checkbox`);
    checks.add(map.corrected);
    written.push({ ref: map.corrected, source: "corrected" });
  }
  return { texts, checks, written };
}

function rectOf(field: PDFField): Rect[] {
  return field.acroField.getWidgets().map((w) => {
    const r = w.getRectangle();
    return [r.x, r.y, r.x + r.width, r.y + r.height] as Rect;
  });
}

/** pdf-lib warns on every load that it drops the forms' XFA layer (expected: we fill the AcroForm fields). */
let quiet = false;
async function quietLoad(bytes: Uint8Array): Promise<PDFDocument> {
  if (!quiet) {
    quiet = true;
    const warn = console.warn.bind(console);
    console.warn = (...args: unknown[]) => { if (!String(args[0]).includes("XFA")) warn(...args); };
  }
  return PDFDocument.load(bytes, { updateMetadata: false });
}

/** Loads the official PDF, fills the recipient copy (and Copy C for a two-up W-2), and flattens the form. */
export async function fillOfficial(draft: Draft, opts: { copyC?: boolean } = {}): Promise<{ doc: PDFDocument; pages: FilledPage[] }> {
  const type = draft.read.formType as Exclude<ReadType, "SSA-1099" | "ID">;
  const map = FORM_MAPS[type];
  if (!map) throw new Error(`${type} is not an IRS fillable form`);
  const doc = await quietLoad(templateBytes(map.file));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const indices = [map.page, ...(opts.copyC && map.copyCPage != null ? [map.copyCPage] : [])];
  const { texts, checks, written } = plan(draft, map);
  const pages: FilledPage[] = [];
  for (const pageIndex of indices) {
    const page = doc.getPage(pageIndex);
    const fields = fieldsOnPage(doc, page);
    const filled: Rect[] = [];
    for (const [ref, { parts, sep }] of texts) {
      const field = fields.get(ref);
      if (!(field instanceof PDFTextField)) throw new Error(`${type}: ${ref} is not a text field on page ${pageIndex + 1}`);
      const text = parts.join(sep);
      const multiline = text.includes("\n");
      if (multiline && !field.isMultiline()) field.enableMultiline();
      const max = field.getMaxLength();
      if (max != null && text.length > max) throw new Error(`${type}: "${ref}" holds ${max} characters, value has ${text.length}`);
      field.setText(text);
      const height = field.acroField.getWidgets()[0]?.getRectangle().height ?? 12;
      const lines = text.split("\n").length;
      // Black text like a printed form (the IRS defaults are blue), sized to fit the box.
      field.acroField.setDefaultAppearance(`/Helv ${Math.max(6, Math.min(9, Math.floor((height - 2) / (lines * 1.17))))} Tf 0 g`);
      filled.push(...rectOf(field));
    }
    for (const ref of checks) {
      const field = fields.get(ref);
      if (!(field instanceof PDFCheckBox)) throw new Error(`${type}: ${ref} is not a checkbox on page ${pageIndex + 1}`);
      field.check();
      filled.push(...rectOf(field));
    }
    pages.push({ doc, pageIndex, written, filled });
  }
  doc.getForm().updateFieldAppearances(font);
  doc.getForm().flatten({ updateFieldAppearances: false });
  return { doc, pages };
}
