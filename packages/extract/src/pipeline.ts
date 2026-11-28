// extract(file): classify the pages, read each form twice, compare, run the code checks, collect the flags.
import type { Classification } from "@agency/core";
import type { CallContext } from "./call.ts";
import { checkForm, type CheckFailure } from "./checks.ts";
import { addUsage, type Usage } from "./cost.ts";
import type { ReaderFile } from "./files.ts";
import { defaultLogger, emit, type ReaderLogger } from "./log.ts";
import { classify, readTwice } from "./read.ts";
import type { RetryOptions } from "./retry.ts";
import { transportFromEnv, type Transport } from "./transport.ts";
import { tinFields, withoutUnreadable, type FieldFlag, type ReadType, type ReadValues } from "./values.ts";

export type ManualReason = string;

export interface ExtractedDocument {
  /** Pages of the file this form is on (1-based). */
  pages: number[];
  formType: ReadType;
  /** needs_check: read, a preparer checks the flagged fields. manual: the reader declined or failed. */
  status: "needs_check" | "manual";
  reason?: ManualReason;
  /** As printed (money as text: code converts with parseMoneyToCents). Null when manual. */
  values: Omit<ReadValues, "unreadable"> | null;
  /** Per field path ("box4", "states.0.box16"): why a preparer must look at it. */
  flags: Record<string, FieldFlag[]>;
  /** Which checks failed (names only). */
  failures: CheckFailure[];
  /** Paths holding tax IDs: encrypt these into the transit record and keep only the last four elsewhere. */
  tinFields: string[];
}

export interface ExtractResult {
  status: "read" | "manual";
  reason?: ManualReason;
  classification: Classification | null;
  documents: ExtractedDocument[];
  /** Pages classified OTHER: not a form the reader knows (the desk may reject them). */
  otherPages: number[];
  usage: Usage;
}

export interface ExtractOptions {
  transport?: Transport;
  logger?: ReaderLogger;
  retry?: RetryOptions;
}

export function contextFrom(options: ExtractOptions = {}): CallContext {
  return { transport: options.transport ?? transportFromEnv(), logger: options.logger ?? defaultLogger(), retry: options.retry };
}

function mergeFlags(...sets: Array<Record<string, FieldFlag[]>>): Record<string, FieldFlag[]> {
  const out: Record<string, FieldFlag[]> = {};
  for (const set of sets) {
    for (const [path, list] of Object.entries(set)) {
      const into = (out[path] ??= []);
      for (const f of list) if (!into.includes(f)) into.push(f);
    }
  }
  return out;
}

const flagCount = (flags: Record<string, FieldFlag[]>, flag: FieldFlag) => Object.values(flags).filter((l) => l.includes(flag)).length;

export async function extract(file: ReaderFile, options: ExtractOptions = {}): Promise<ExtractResult> {
  const ctx = contextFrom(options);
  const started = Date.now();
  const cls = await classify(ctx, file);
  if (!cls.ok) {
    emit(ctx.logger, "extract", { status: "manual", reason: `classify_${cls.reason}`, ms: Date.now() - started, cost: cls.usage.cost });
    return { status: "manual", reason: `classify_${cls.reason}`, classification: null, documents: [], otherPages: [], usage: cls.usage };
  }
  let usage = cls.usage;
  const documents: ExtractedDocument[] = [];
  const otherPages: number[] = [];
  for (const p of cls.value.pages) {
    if (p.formType === "OTHER") { otherPages.push(p.page); continue; }
    const type = p.formType;
    const two = await readTwice(ctx, file, type, { page: p.page, copies: p.copies });
    usage = addUsage(usage, two.usage);
    if (!two.ok) {
      const reason = `read${two.read}_${two.reason}`;
      documents.push({ pages: [p.page], formType: type, status: "manual", reason, values: null, flags: {}, failures: [], tinFields: [] });
      emit(ctx.logger, "document", { formType: type, page: p.page, status: "manual", reason });
      continue;
    }
    const checks = checkForm(type, two.values);
    const flags = mergeFlags(two.flags, checks.flags);
    documents.push({
      pages: [p.page], formType: type, status: "needs_check", values: withoutUnreadable(two.values), flags,
      failures: checks.failures, tinFields: tinFields(two.values),
    });
    emit(ctx.logger, "document", {
      formType: type, page: p.page, status: "needs_check", flagged: Object.keys(flags).length,
      disagree: flagCount(flags, "reads_disagree"), unreadable: flagCount(flags, "unreadable"),
      checkFailed: flagCount(flags, "check_failed"), notParsed: flagCount(flags, "not_parsed"),
    });
  }
  const manual = documents.length > 0 && documents.every((d) => d.status === "manual");
  const status = manual || documents.length === 0 && otherPages.length === 0 ? "manual" : "read";
  emit(ctx.logger, "extract", { status, documents: documents.length, other: otherPages.length, ms: Date.now() - started, calls: usage.calls, cost: usage.cost });
  return { status, ...(manual ? { reason: "every_form_manual" } : {}), classification: cls.value, documents, otherPages, usage };
}
