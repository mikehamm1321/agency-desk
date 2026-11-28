// Server only. The reader (@agency/extract) is loaded on first use with a dynamic import: it is an ES module that
// reads its own location (import.meta), and the desk's Node tests load this folder as CommonJS.
import type { DocValues } from "./fields.ts";
import type { FieldFlag } from "./types.ts";

export interface CheckFailureLite {
  path: string;
  check: string;
  flag: FieldFlag;
}
/** The reader's code checks on one form's values (checkForm). */
export type CheckFn = (values: DocValues) => CheckFailureLite[];

export type Reader = typeof import("@agency/extract");

let loaded: Promise<Reader> | null = null;

export function loadReader(): Promise<Reader> {
  loaded ??= import("@agency/extract").catch((e: unknown) => {
    loaded = null;
    throw e;
  });
  return loaded;
}

export async function loadChecks(): Promise<CheckFn> {
  const { checkForm } = await loadReader();
  return (values) => checkForm(values.formType, { ...values, unreadable: [] }).failures;
}
