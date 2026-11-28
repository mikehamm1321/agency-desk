// Orchestration: plan -> values -> expected JSON -> clean PDF -> phone photos.
import { mkdir, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { buildExpected, type ExpectedFile, type Meta } from "./expected.ts";
import { phonePhoto, rasterize } from "./photo.ts";
import { buildPlan, type DocPlan } from "./plan.ts";
import { renderDocument, type OutPage } from "./render.ts";
import { Rng } from "./rng.ts";
import type { Draft, Flags, ReadType } from "./types.ts";
import { div, f1098, f1098e, f1098t, g, int, k, misc, nec, r } from "./values/info.ts";
import { f1095a, id, ssa } from "./values/other.ts";
import { w2 } from "./values/w2.ts";

export const VALUES: Record<ReadType, (rng: Rng, f: Flags) => Draft> = {
  "W-2": w2, "1099-NEC": nec, "1099-INT": int, "1099-DIV": div, "1099-MISC": misc, "1099-R": r, "1099-G": g, "1099-K": k,
  "SSA-1099": ssa, "1098": f1098, "1098-T": f1098t, "1098-E": f1098e, "1095-A": f1095a, ID: id,
};

export function draftsFor(seed: number, doc: DocPlan): Draft[] {
  const rng = new Rng(`doc/${seed}/${doc.id}`);
  return doc.forms.map((fp, j) => VALUES[fp.type](rng.fork(`form-${j}`), fp.flags));
}

export function expectedFor(seed: number, doc: DocPlan, drafts = draftsFor(seed, doc)): ExpectedFile {
  const drawn = doc.forms.map((f) => f.type === "SSA-1099" || f.type === "ID");
  const source: Meta["source"] = drawn.every(Boolean) ? "drawn" : drawn.some(Boolean) ? "mixed" : "irs-fillable";
  return buildExpected(doc.id, seed, drafts, doc.forms.map((f) => f.copies), source);
}

/** Expected files only (no PDFs, no photos): fast, used by the determinism tests. */
export function expectedSet(seed: number): Array<{ doc: DocPlan; expected: ExpectedFile }> {
  return buildPlan(seed).map((doc) => ({ doc, expected: expectedFor(seed, doc) }));
}

const DPI = 200;

function keepBox(page: OutPage, s: number): [number, number, number, number] {
  const [rx0, , , ry1] = page.region;
  const pad = 4;
  const fs = [...page.filled, ...page.keep];
  if (!fs.length) fs.push(page.region);
  const x0 = Math.min(...fs.map((r) => r[0])) - pad, y0 = Math.min(...fs.map((r) => r[1])) - pad;
  const x1 = Math.max(...fs.map((r) => r[2])) + pad, y1 = Math.max(...fs.map((r) => r[3])) + pad;
  const [w, h] = [(page.region[2] - rx0) * s, (ry1 - page.region[1]) * s];
  return [Math.max(0, (x0 - rx0) * s), Math.max(0, (ry1 - y1) * s), Math.min(w, (x1 - rx0) * s), Math.min(h, (ry1 - y0) * s)];
}

export interface DocResult {
  id: string;
  files: string[];
  expected: ExpectedFile;
}

export async function generateDocument(seed: number, doc: DocPlan, outDir: string, opts: { photos: boolean }): Promise<DocResult> {
  const drafts = draftsFor(seed, doc);
  const expected = expectedFor(seed, doc, drafts);
  const rng = new Rng(`render/${seed}/${doc.id}`);
  const rendered = await renderDocument(doc.forms, drafts, rng);
  const files = [`${doc.id}.pdf`];
  await writeFile(join(outDir, `${doc.id}.pdf`), rendered.pdf);
  if (opts.photos) {
    for (let n = 1; n <= doc.photos; n++) {
      const page = rendered.pages[Math.min(n, rendered.pages.length) - 1] as OutPage;
      const png = await rasterize(rendered.pdf, page.page, page.height, page.region, DPI);
      const { jpeg, params } = await phonePhoto(png, keepBox(page, DPI / 72), rng.fork(`photo-${n}`), page.page);
      const file = `${doc.id}.photo-${n}.jpg`;
      await writeFile(join(outDir, file), jpeg);
      expected.meta.photos.push({ file, ...params });
      files.push(file);
    }
  }
  await writeFile(join(outDir, `${doc.id}.expected.json`), `${JSON.stringify(expected, null, 2)}\n`);
  files.push(`${doc.id}.expected.json`);
  return { id: doc.id, files, expected };
}

export interface RunOptions {
  seed: number;
  outDir: string;
  samples?: boolean;
  only?: string[];
  photos?: boolean;
  jobs?: number;
  onDone?: (r: DocResult) => void;
}

export async function generate(o: RunOptions): Promise<{ docs: DocPlan[]; results: DocResult[] }> {
  let docs = buildPlan(o.seed);
  if (o.samples) docs = docs.filter((d) => d.sample);
  if (o.only?.length) docs = docs.filter((d) => o.only!.includes(d.id));
  await mkdir(o.outDir, { recursive: true });
  const results: DocResult[] = new Array(docs.length);
  let next = 0;
  const jobs = Math.max(1, o.jobs ?? availableParallelism());
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (next < docs.length) {
      const i = next++;
      const r = await generateDocument(o.seed, docs[i] as DocPlan, o.outDir, { photos: o.photos ?? true });
      results[i] = r;
      o.onDone?.(r);
    }
  }));
  const index = {
    generator: "formgen/1", seed: o.seed, count: results.length,
    documents: results.map((r, i) => ({
      id: r.id, files: r.files, sample: docs[i]!.sample,
      forms: docs[i]!.forms.map((f) => f.type), trap: docs[i]!.forms.find((f) => f.flags.trap)?.flags.trap ?? null,
      tags: r.expected.meta.tags,
    })),
  };
  await writeFile(join(o.outDir, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
  return { docs, results };
}
