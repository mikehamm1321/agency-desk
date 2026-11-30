// Demo mode only (AGENCY_DEMO=1): the ready-made sample client and the sample documents the demo offers. Every name,
// number and document is made up; the photos under public/demo/ are her forms on the official 2026 IRS forms
// (tools/formgen/src/demo-samples.ts, values in sample-values.ts), with a small "Sample document" note in the margin.
// Safe in the browser: no secrets, nothing read from a real client. Pages decide demo mode on the server
// (isDemoMode) and pass it down.
import { ISSUERS, type SampleId } from "./sample-values.ts";

/** The sample client of the seeded demo link (DEMO_TOKENS.valid) and the new-client form's prefill. */
export const SAMPLE_CLIENT = {
  name: "Rosa Ejemplo",
  /** made up: 555-01xx numbers are reserved for fiction */
  phone: "(555) 010-0123",
} as const;

export interface SampleDoc {
  /** the sample's id for /api/demo-read (sample-values.ts) */
  id: SampleId;
  /** the checklist code it matches */
  form: string;
  /** who issued it (the name on the sample client's checklist) */
  from: string;
  /** the committed photo, served from public/demo/ */
  src: string;
  /** the name it is sent under; demo.ts ticks the matching checklist item for exactly these names */
  fileName: string;
}

export const SAMPLE_DOCS: readonly SampleDoc[] = [
  { id: "w2", form: "W-2", from: ISSUERS.w2.name, src: "/demo/w2.jpg", fileName: "sample-w2.jpg" },
  { id: "1099-nec", form: "1099-NEC", from: ISSUERS["1099-nec"].name, src: "/demo/1099-nec.jpg", fileName: "sample-1099-nec.jpg" },
  { id: "1099-int", form: "1099-INT", from: ISSUERS["1099-int"].name, src: "/demo/1099-int.jpg", fileName: "sample-1099-int.jpg" },
];

/** The form a sample document's file name stands for, or null for any other name. */
export function sampleFormOf(fileName: string | null | undefined): string | null {
  return SAMPLE_DOCS.find((d) => d.fileName === fileName)?.form ?? null;
}

/** Demo mode, as the home page and the upload pages decide it: AGENCY_DEMO is exactly "1". Server only. */
export function isDemoMode(env: Record<string, string | undefined> = process.env): boolean {
  return env.AGENCY_DEMO === "1";
}
