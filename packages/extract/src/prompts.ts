// Prompts. The box table comes from FORM_SPECS, so the reader is told exactly the keys the schema demands.
import { FORM_SPECS, FormType } from "@agency/core";
import type { ReadType } from "./values.ts";
import { sha256 } from "./files.ts";

export const SYSTEM_PROMPT = [
  "You transcribe US tax documents for the preparers of a small tax office. A preparer checks every value you return",
  "against the document, and code checks the arithmetic, so transcribe exactly what is printed and never compute,",
  "correct, complete or guess a value.",
  "",
  "Rules:",
  "- Return every value as the text printed on the form. Money too: keep its commas and cents as printed (\"52,340.18\").",
  "- A box that is blank, or not on the form, is \"\" (empty text). A checkbox is \"checked\", \"unchecked\", or",
  "  \"blank\" when it is not on the form. `taxYear` is \"\" when no year is printed.",
  "- If a box prints a word instead of an amount (for example \"NONE\"), return the word.",
  "- A box with several printed lines (a name and address block, a phone number) joins its lines with \"\\n\" in the",
  "  order name, street and unit, \"City, ST ZIP\", phone. A name printed in separate first, last and suffix fields is",
  "  joined with single spaces.",
  "- Where one printed field holds both the state and the payer's state number, split it: the two-letter state code",
  "  goes in `state` and the number in `stateId`.",
  "- Tax ID numbers are transcribed as printed, masked or not (\"***-**-1234\").",
  "- Codes (box 12 codes, distribution codes, Treasury Tipped Occupation Codes) are copied as printed. Do not check",
  "  them against any list.",
  "- `taxYear` is the four-digit year the form is for, as printed. `corrected` is true only if the CORRECTED box is checked.",
  "- If you can see a box but cannot read its value with confidence (blur, glare, a fold, handwriting, a cut-off edge),",
  "  give your best reading and add its key to `unreadable`. Group fields are named like `states.0.box16` (rows from 0).",
  "- Repeated copies of the same form on one page (Copy B and Copy C of a W-2) are one form: read one copy.",
  "- Read only what is on the page named in the request.",
].join("\n");

export function classifyText(isPdf: boolean): string {
  return [
    "Classify this document for the office's intake.",
    isPdf ? "For every page of the PDF, in order, say which form it is." : "This is a photo of one page: page 1.",
    `Use one of: ${FormType.options.join(", ")}. A driver's license or state ID is ID. Anything else (a letter, a`,
    "bank statement, a blank page, a form not in the list) is OTHER.",
    "`copies` is how many copies of the same form are printed on that page (a W-2 sheet often has 2 or 4).",
  ].join("\n");
}

/** The box table for one form: key, printed box number and label, in box order. */
export function boxTable(type: ReadType): string {
  const spec = FORM_SPECS[type];
  const line = (key: string, box: string, label: string, kind: string) => `${key} | ${box || "-"} | ${label} | ${kind}`;
  const out = [`Form ${type}: ${spec.title}.`, "key | box | label | kind", ...spec.boxes.map((b) => line(b.key, b.box, b.label, b.kind))];
  for (const g of spec.groups) {
    out.push(`Group \`${g.key}\` (${g.label}), one row per printed line, at most ${g.max} rows, only lines that hold something:`);
    for (const b of g.boxes) out.push(line(`${g.key}[].${b.key}`, b.box, b.label, b.kind));
  }
  return out.join("\n");
}

export function readText(type: ReadType, page: number, copies: number, isPdf: boolean): string {
  return [
    `Read the ${type} on ${isPdf ? `page ${page} of this PDF` : "this photo"} into the schema.`,
    copies > 1 ? `The page holds ${copies} copies of the same form: read one copy.` : "",
    "",
    boxTable(type),
  ].filter((x, i) => x !== "" || i === 2).join("\n");
}

/** Hash of every prompt text the reader can send, part of each request key. */
export function promptHash(): string {
  return sha256(JSON.stringify([SYSTEM_PROMPT, classifyText(true), classifyText(false), ...Object.keys(FORM_SPECS).map((t) => readText(t as ReadType, 1, 1, true))]));
}
