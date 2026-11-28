// The expected file written next to each document (<id>.expected.json).
//
// One form in the PDF (most documents):
//   { formType, taxYear, corrected, boxes, groups, unreadable: [],   <- exactly readSchemaFor(formType)
//     trap?: "box4_not_6_2_percent",                                  <- only on the 20 trap documents
//     meta: { id, seed, generator, classification, tags, photos } }
// Several forms in one PDF (multi-*.pdf):
//   { forms: [ { pages: [1], ...readSchemaFor(formType) fields, trap? }, ... ], meta: { ... } }
//
// `meta.classification` is the Classification contract for the whole PDF (page -> formType, copies).
// Strip `trap`, `pages` and `meta` (readParts does it) before comparing with the reader's output.
// Composite text boxes join their printed lines with "\n" in a fixed order: name, street and unit, "City, ST ZIP",
// phone; a name printed in first/last/suffix fields is joined with spaces.
import type { Classification } from "@agency/core";
import type { PhotoParams } from "./photo.ts";
import type { Draft, ReadOutput, TrapTag } from "./types.ts";

export const GENERATOR = "formgen/1";

export interface Meta {
  id: string;
  seed: number;
  generator: string;
  source: "irs-fillable" | "drawn" | "mixed";
  classification: Classification;
  tags: string[];
  photos: Array<{ file: string } & PhotoParams>;
}

export type SingleExpected = ReadOutput & { trap?: TrapTag; meta: Meta };
export type MultiExpected = { forms: Array<ReadOutput & { pages: number[]; trap?: TrapTag }>; meta: Meta };
export type ExpectedFile = SingleExpected | MultiExpected;

export function buildExpected(id: string, seed: number, drafts: Draft[], copies: number[], source: Meta["source"]): ExpectedFile {
  const tags = [...new Set(drafts.flatMap((d) => d.tags))].sort();
  if (copies.some((c) => c > 1)) tags.push("two_up");
  if (drafts.length > 1) tags.push("multi_form");
  const meta: Meta = {
    id, seed, generator: GENERATOR, source,
    classification: { pages: drafts.map((d, i) => ({ page: i + 1, formType: d.read.formType, copies: copies[i] ?? 1 })) },
    tags: tags.sort(),
    photos: [],
  };
  if (drafts.length === 1) {
    const d = drafts[0] as Draft;
    return { ...d.read, ...(d.trap ? { trap: d.trap } : {}), meta };
  }
  return { forms: drafts.map((d, i) => ({ pages: [i + 1], ...d.read, ...(d.trap ? { trap: d.trap } : {}) })), meta };
}

/** The reader-shaped parts of an expected file, with page numbers and the trap tag (if any). */
export function readParts(file: ExpectedFile): Array<{ pages: number[]; read: ReadOutput; trap?: TrapTag }> {
  const strip = (x: object): ReadOutput => {
    const { trap: _t, meta: _m, pages: _p, ...rest } = x as Record<string, unknown>;
    void _t; void _m; void _p;
    return rest as unknown as ReadOutput;
  };
  if ("forms" in file) return file.forms.map((f) => ({ pages: f.pages, read: strip(f), ...(f.trap ? { trap: f.trap } : {}) }));
  return [{ pages: [1], read: strip(file), ...(file.trap ? { trap: file.trap } : {}) }];
}
