import { FORM_SPECS } from "@agency/core";
import { PDFCheckBox, PDFDocument, PDFTextField } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { fieldsOnPage, fillOfficial, plan } from "../src/irs/fill.ts";
import { FORM_MAPS, type FormMap, type Placement } from "../src/irs/maps.ts";
import { readManifest, templateBytes } from "../src/irs/templates.ts";
import { draftsFor } from "../src/generate.ts";
import { buildPlan } from "../src/plan.ts";

const maps = Object.values(FORM_MAPS);

/** Every field ref a map places, with whether it is a checkbox. */
function placedRefs(map: FormMap): Map<string, "text" | "check"> {
  const out = new Map<string, "text" | "check">();
  const add = (pl: Placement) => {
    if (pl.kind === "text") out.set(pl.ref, "text");
    if (pl.kind === "check") out.set(pl.ref, "check");
    if (pl.kind === "party") for (const r of Object.values(pl.refs)) out.set(r as string, "text");
    if (pl.kind === "name") for (const r of Object.values(pl.refs)) out.set(r, "text");
  };
  Object.values(map.boxes).forEach(add);
  for (const g of Object.values(map.groups)) {
    g.rows?.forEach((r) => Object.values(r).forEach(add));
    if (g.joined) out.set(g.joined.ref, "text");
  }
  if (map.year) out.set(map.year, "text");
  if (map.corrected) out.set(map.corrected, "check");
  return out;
}

async function load(map: FormMap) {
  const doc = await PDFDocument.load(templateBytes(map.file), { updateMetadata: false });
  return doc;
}

const plans = buildPlan(1);

describe("IRS templates", () => {
  it("are pinned in irs-manifest.json with url, sha256 and revision", () => {
    const m = readManifest();
    expect(m.map((e) => e.form).sort()).toEqual(maps.map((x) => x.type).sort());
    for (const e of m) {
      expect(e.url).toBe(`https://www.irs.gov/pub/irs-pdf/${e.file}.pdf`);
      expect(e.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(e.revision).toMatch(/2024|2025|2026/);
    }
  });
});

describe.each(maps)("field map $type", (map) => {
  it("places every spec box and every group box", () => {
    const spec = FORM_SPECS[map.type];
    expect(Object.keys(map.boxes).sort()).toEqual(spec.boxes.map((b) => b.key).sort());
    for (const g of spec.groups) {
      const gm = map.groups[g.key];
      expect(gm, g.key).toBeDefined();
      if (gm!.joined) continue;
      expect(gm!.rows!.length, g.key).toBe(g.max);
      for (const row of gm!.rows!) expect(Object.keys(row).sort()).toEqual(g.boxes.map((b) => b.key).sort());
    }
    expect(Object.keys(map.groups).sort()).toEqual(spec.groups.map((g) => g.key).sort());
  });

  it("maps every field on the page to a spec box or a listed reason, and every ref to a real field", async () => {
    const doc = await load(map);
    for (const pageIndex of [map.page, ...(map.copyCPage != null ? [map.copyCPage] : [])]) {
      const fields = fieldsOnPage(doc, doc.getPage(pageIndex));
      const placed = placedRefs(map);
      for (const [ref, kind] of placed) {
        const f = fields.get(ref);
        expect(f, `${ref} on page ${pageIndex + 1}`).toBeDefined();
        expect(kind === "check" ? f instanceof PDFCheckBox : f instanceof PDFTextField, `${ref} kind`).toBe(true);
      }
      const unmapped = [...fields.keys()].filter((ref) => !placed.has(ref) && !map.notBoxes.some(([re]) => re.test(ref)));
      expect(unmapped, "fields with no spec box").toEqual([]);
      for (const [re] of map.notBoxes) expect([...fields.keys()].some((ref) => re.test(ref)), String(re)).toBe(true);
      for (const [re] of map.notBoxes) for (const ref of placed.keys()) expect(re.test(ref), `${ref} is both placed and not a box`).toBe(false);
    }
  });

  it("writes only mapped fields and every value of the generated documents", async () => {
    const docs = plans.filter((d) => d.forms.some((f) => f.type === map.type));
    expect(docs.length).toBeGreaterThan(0);
    const placed = placedRefs(map);
    for (const d of docs) {
      const drafts = draftsFor(1, d).filter((x) => x.read.formType === map.type);
      for (const draft of drafts) {
        const { written } = plan(draft, map);
        for (const w of written) expect(placed.has(w.ref), `${d.id}: ${w.ref}`).toBe(true);
        const sources = new Set(written.map((w) => w.source));
        for (const [k, v] of Object.entries(draft.read.boxes)) if (v != null && v !== false) expect(sources.has(`box:${k}`), `${d.id} box ${k}`).toBe(true);
        for (const [gk, rows] of Object.entries(draft.read.groups)) {
          rows.forEach((row, i) => {
            for (const [k, v] of Object.entries(row)) {
              if (v == null || v === false || (gk === "months" && k === "month")) continue;
              const tag = gk === "months" ? `group:${gk}.${String(row.month)}.${k}` : map.groups[gk]?.joined ? `group:${gk}.${i}` : `group:${gk}.${i}.${k}`;
              expect(sources.has(tag), `${d.id} ${tag}`).toBe(true);
            }
          });
        }
        if (draft.read.corrected) expect(sources.has("corrected")).toBe(true);
        if (map.year) expect(sources.has("year")).toBe(true);
      }
    }
  });

  it("fills and flattens the official PDF", async () => {
    const d = plans.find((x) => x.forms[0]!.type === map.type)!;
    const [draft] = draftsFor(1, d);
    const { doc, pages } = await fillOfficial(draft!, { copyC: map.type === "W-2" });
    expect(doc.getForm().getFields().length).toBe(0);
    expect(pages[0]!.filled.length).toBeGreaterThan(5);
  });
});

describe("contract and 2026 forms agree", () => {
  it.each(maps)("$type has no contract mismatch and every spec box has a printed field", (m) => {
    expect(m.contractMismatches).toEqual([]);
    const blanks = Object.entries(m.boxes).filter(([, p]) => p.kind === "none").map(([k]) => k);
    expect(blanks, "spec boxes with no field").toEqual([]);
  });

  it("leaves out only fields that are not tax boxes", () => {
    const reasons = maps.flatMap((m) => m.notBoxes.map(([re, why]) => `${m.type} ${String(re)}: ${why}`));
    expect(reasons).toEqual([
      "W-2 /^f17$/: box 9 (shaded, not used on the 2026 W-2)",
      "W-2 /^f(4[5-9]|[5-8]\\d)$|^c[5-8]$/: second W-2 on the sheet (bottom copy, same boxes)",
      "1095-A /^c1$/: VOID checkbox (a void form is never sent to a client)",
    ]);
  });
});
