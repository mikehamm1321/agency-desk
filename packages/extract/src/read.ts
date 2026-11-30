// classify, readForm and readTwice: the three kinds of call the pipeline makes.
import { Classification, FORM_SPECS, readSchemaFor } from "@agency/core";
import { structuredCall, type CallContext, type CallResult } from "./call.ts";
import { addUsage, type Usage } from "./cost.ts";
import { compareReads } from "./compare.ts";
import type { ReaderFile } from "./files.ts";
import { classifyText, readText } from "./prompts.ts";
import { kindOf, normalizePath, type FieldFlag, type ReadType, type ReadValues } from "./values.ts";
import { fromWire, wireSchemaFor } from "./wire.ts";

const schemas = new Map<ReadType, ReturnType<typeof readSchemaFor>>();
/** One app schema object per form type (readSchemaFor). */
export function schemaFor(type: ReadType): ReturnType<typeof readSchemaFor> {
  let s = schemas.get(type);
  if (!s) { s = readSchemaFor(type); schemas.set(type, s); }
  return s;
}
const wires = new Map<ReadType, ReturnType<typeof wireSchemaFor>>();
/** One wire schema object per form type (what the API is given), so its JSON schema and hash are computed once. */
export function wireFor(type: ReadType): ReturnType<typeof wireSchemaFor> {
  let s = wires.get(type);
  if (!s) { s = wireSchemaFor(type); wires.set(type, s); }
  return s;
}

/** Pages, form type per page and copies per page. A photo is one page. */
export async function classify(ctx: CallContext, file: ReaderFile): Promise<CallResult<Classification>> {
  const isPdf = file.mimeType === "application/pdf";
  const r = await structuredCall(ctx, { purpose: "classify", file, schema: Classification, text: classifyText(isPdf), formType: null, page: 0, readIndex: 0 });
  if (!r.ok) return r;
  const pages = r.value.pages.map((p) => p.page);
  // Pages must be distinct and in order; a photo has exactly page 1.
  const ordered = pages.every((p, i) => i === 0 || p > (pages[i - 1] as number));
  if (!ordered || (!isPdf && (pages.length !== 1 || pages[0] !== 1))) return { ok: false, reason: "schema_mismatch", usage: r.usage };
  return r;
}

export interface ReadOptions {
  page?: number;
  copies?: number;
  /** 1 or 2: the two independent reads are separate requests with separate keys. */
  readIndex?: number;
}

/** One structured read of one form: the model fills wireSchemaFor(type); code converts it and validates it with readSchemaFor(type). */
export async function readForm(ctx: CallContext, file: ReaderFile, type: ReadType, options: ReadOptions = {}): Promise<CallResult<ReadValues>> {
  const page = options.page ?? 1;
  const r = await structuredCall(ctx, {
    purpose: "read", file, schema: wireFor(type), text: readText(type, page, options.copies ?? 1, file.mimeType === "application/pdf"),
    formType: type, page, readIndex: options.readIndex ?? 1,
  });
  if (!r.ok) return r;
  const value = fromWire(type, r.value);
  if (!value) return { ok: false, reason: "schema_mismatch", usage: r.usage };
  return { ...r, value };
}

export type TwiceResult =
  | { ok: true; values: ReadValues; second: ReadValues; flags: Record<string, FieldFlag[]>; usage: Usage }
  | { ok: false; reason: string; read: 1 | 2; usage: Usage; category?: string | null };

/**
 * Two independent reads (separate requests, no shared context; they run one after the other so the second can
 * reuse the cached file prefix). Every field where they differ is flagged `reads_disagree`; every key either read
 * marked unreadable is flagged `unreadable`. The values kept are read 1's: a flagged value is for a person to check.
 */
export async function readTwice(ctx: CallContext, file: ReaderFile, type: ReadType, options: Omit<ReadOptions, "readIndex"> = {}): Promise<TwiceResult> {
  const first = await readForm(ctx, file, type, { ...options, readIndex: 1 });
  if (!first.ok) return { ok: false, reason: first.reason, read: 1, usage: first.usage, category: first.category };
  const second = await readForm(ctx, file, type, { ...options, readIndex: 2 });
  const usage = addUsage(first.usage, second.usage);
  if (!second.ok) return { ok: false, reason: second.reason, read: 2, usage, category: second.category };
  const flags: Record<string, FieldFlag[]> = {};
  const add = (path: string, flag: FieldFlag) => {
    const list = (flags[path] ??= []);
    if (!list.includes(flag)) list.push(flag);
  };
  for (const path of compareReads(first.value, second.value)) add(path, "reads_disagree");
  for (const raw of [...first.value.unreadable, ...second.value.unreadable]) {
    const path = normalizePath(raw);
    // A group named without a row ("states") flags the group; an unknown key is ignored.
    if (kindOf(type, path) != null || isGroup(type, path)) add(path, "unreadable");
  }
  return { ok: true, values: first.value, second: second.value, flags, usage };
}

function isGroup(type: ReadType, path: string): boolean {
  return FORM_SPECS[type].groups.some((g) => g.key === path);
}
