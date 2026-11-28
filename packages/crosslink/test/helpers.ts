// The committed samples as hand-off documents, and helpers to look for tax ID numbers in any output.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FORM_SPECS } from "@agency/core";
import { readParts, type ExpectedFile } from "../../../tools/formgen/src/expected.ts";
import type { HandoffDocument } from "../src/index.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SAMPLES_DIR = join(HERE, "..", "..", "..", "tests", "fixtures", "forms", "samples");

export interface Sample {
  id: string;
  doc: HandoffDocument;
}

/** Every form in every committed sample, as a checked document (checked by a made-up preparer). */
export function samples(): Sample[] {
  const out: Sample[] = [];
  for (const f of readdirSync(SAMPLES_DIR).filter((x) => x.endsWith(".expected.json")).sort()) {
    const id = f.replace(/\.expected\.json$/, "");
    const file = JSON.parse(readFileSync(join(SAMPLES_DIR, f), "utf8")) as ExpectedFile;
    readParts(file).forEach((p, i) => {
      out.push({ id: i === 0 ? id : `${id}#${i}`, doc: { ...p.read, checkedBy: "Ana Preparer", checkedAt: "2027-02-03T17:20:00Z" } });
    });
  }
  return out;
}

export function sample(id: string): HandoffDocument {
  const s = samples().find((x) => x.id === id);
  if (!s) throw new Error(`no sample ${id}`);
  return structuredClone(s.doc);
}

/** Full tax ID numbers of a document (9 digits), from every tin box and the SSA claim number. */
export function fullTins(doc: HandoffDocument): string[] {
  const spec = FORM_SPECS[doc.formType];
  const out: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string" && v.replace(/\D/g, "").length >= 9) out.push(v);
  };
  for (const b of spec.boxes) if (b.kind === "tin") add(doc.boxes[b.key]);
  for (const g of spec.groups) for (const row of doc.groups[g.key] ?? []) for (const b of g.boxes) if (b.kind === "tin") add(row[b.key]);
  if (doc.formType === "SSA-1099") add(doc.boxes.claimNumber);
  return out;
}

/** Whether text holds any of these tax IDs: dashed, plain digits, or with spaces between digit groups. */
export function containsTin(text: string, tins: readonly string[]): string | null {
  const squashed = text.replace(/[\s-]/g, "");
  for (const t of tins) {
    const d = t.replace(/\D/g, "").slice(0, 9);
    if (squashed.includes(d)) return t.slice(-4);
  }
  return null;
}
