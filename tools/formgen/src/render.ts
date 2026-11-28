// Assembles the clean PDF of one document from its forms: official pages filled and flattened, look-alikes drawn,
// a single W-2 cut to its top copy, a two-up W-2 sheet built from Copy B and Copy C.
import { PDFDocument } from "pdf-lib";
import { drawId, drawSsa1099 } from "./drawn.ts";
import { fillOfficial, type Rect, type Written } from "./irs/fill.ts";
import { FORM_MAPS } from "./irs/maps.ts";
import type { FormPlan } from "./plan.ts";
import type { Rng } from "./rng.ts";
import type { Draft } from "./types.ts";

export interface OutPage {
  /** 1-based page number in the output PDF. */
  page: number;
  height: number;
  region: Rect;
  filled: Rect[];
  /** Printed text to keep in a photo besides the filled boxes (the tax year). */
  keep: Rect[];
}

export interface Rendered {
  pdf: Uint8Array;
  pages: OutPage[];
  written: Written[][];
}

const FIXED_DATE = new Date(Date.UTC(2027, 0, 20, 12, 0, 0));
const HALF = 396;

const shift = (r: Rect, dy: number): Rect => [r[0], r[1] + dy, r[2], r[3] + dy];
const clip = (r: Rect, h: number): Rect => [r[0], Math.max(0, r[1]), r[2], Math.min(h, r[3])];

export async function renderDocument(forms: FormPlan[], drafts: Draft[], rng: Rng): Promise<Rendered> {
  const out = await PDFDocument.create({ updateMetadata: false });
  out.setTitle("Made-up tax form (test fixture)");
  out.setProducer("formgen (Agency Desk test fixtures)");
  out.setCreator("formgen");
  out.setCreationDate(FIXED_DATE);
  out.setModificationDate(FIXED_DATE);
  const pages: OutPage[] = [];
  const written: Written[][] = [];
  for (let i = 0; i < drafts.length; i++) {
    const draft = drafts[i] as Draft;
    const fp = forms[i] as FormPlan;
    const type = draft.read.formType;
    const pageNo = pages.length + 1;
    if (type === "SSA-1099" || type === "ID") {
      const drawn = type === "ID" ? await drawId(draft, rng.fork(`id-${i}`)) : await drawSsa1099(draft);
      const [p] = await out.copyPages(drawn.doc, [0]);
      out.addPage(p);
      pages.push({ page: pageNo, height: p!.getHeight(), region: drawn.region, filled: drawn.filled, keep: drawn.keep });
      written.push([]);
      continue;
    }
    const map = FORM_MAPS[type];
    const twoUp = fp.copies === 2;
    const { doc, pages: filledPages } = await fillOfficial(draft, { copyC: twoUp });
    const b = filledPages[0]!;
    written.push(b.written);
    if (type === "W-2") {
      // The official sheet holds two W-2s; a real one is cut to one copy, or printed two-up (Copy B over Copy C).
      const box = { left: 0, bottom: HALF, right: 612, top: 792 };
      // copyPages first: it resolves the resources the IRS pages inherit from the page tree, which embedPage does not.
      const flat = await PDFDocument.create({ updateMetadata: false });
      const copied = await flat.copyPages(doc, filledPages.map((x) => x.pageIndex));
      copied.forEach((p) => flat.addPage(p));
      if (twoUp) {
        const c = filledPages[1]!;
        const [top, bottom] = await out.embedPages([flat.getPage(0), flat.getPage(1)], [box, box]);
        const page = out.addPage([612, 792]);
        page.drawPage(top!, { x: 0, y: HALF });
        page.drawPage(bottom!, { x: 0, y: 0 });
        const filled = [...b.filled, ...c.filled.map((r) => shift(r, -HALF))];
        const keep = (map.keep ?? []).flatMap((r) => [r, shift(r, -HALF)]);
        pages.push({ page: pageNo, height: 792, region: [20, 4, 600, 776], filled, keep });
      } else {
        const [top] = await out.embedPages([flat.getPage(0)], [box]);
        const page = out.addPage([612, HALF]);
        page.drawPage(top!, { x: 0, y: 0 });
        pages.push({ page: pageNo, height: HALF, region: clip(shift(map.region, -HALF), HALF), filled: b.filled.map((r) => shift(r, -HALF)), keep: (map.keep ?? []).map((r) => shift(r, -HALF)) });
      }
      continue;
    }
    const [p] = await out.copyPages(doc, [b.pageIndex]);
    out.addPage(p);
    pages.push({ page: pageNo, height: p!.getHeight(), region: map.region, filled: b.filled, keep: map.keep ?? [] });
  }
  const pdf = await out.save({ useObjectStreams: true });
  return { pdf, pages, written };
}
