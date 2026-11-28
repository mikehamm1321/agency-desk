// Server only. The sample season for the in-memory mock: made-up clients, their checklists, and documents read
// from the committed sample photos (tests/fixtures/forms/samples) by @agency/extract in replay mode. Never the live
// API: the replay transport answers only from recorded replies and throws for anything else.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { ChecklistItem, Language, TaxDocumentView } from "@agency/core/contracts";
import type { ExtractResult } from "@agency/extract";
import { loadReader } from "./reader.ts";

export interface SeedClient {
  id: string;
  label: string;
  language: Language;
  checklist: Omit<ChecklistItem, "updatedAt">[];
  lastSeason: { expected: string; from: string | null }[];
  /** Upload link sent this many days ago, opened `uses` times; null when none was sent. */
  link: { daysAgo: number; uses: number } | null;
}

export interface SeedDocument {
  id: string;
  clientId: string;
  checklistItemId: string;
  file: string;
  minutesAgo: number;
  source: TaxDocumentView["source"];
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const seedId = id;

/** Clients 1xx, documents 2xx, checklist items 3xx. Every name is made up and matches its sample form. */
export const SEED_CLIENTS: SeedClient[] = [
  { id: id(101), label: "Hernández Peña, Begoña", language: "es", link: { daysAgo: 9, uses: 2 },
    checklist: [{ id: id(301), expected: "W-2", from: "Harborlight Logistics LLC", status: "received" },
      { id: id(302), expected: "1099-INT", from: "Pacific Coast Credit Union", status: "expected" }],
    lastSeason: [{ expected: "W-2", from: "Harborlight Logistics LLC" }, { expected: "1099-INT", from: "Pacific Coast Credit Union" }] },
  { id: id(102), label: "Martínez, Germán", language: "es", link: { daysAgo: 8, uses: 1 },
    checklist: [{ id: id(303), expected: "W-2", from: "Ashgrove Home Health Services Inc.", status: "received" }],
    lastSeason: [{ expected: "W-2", from: "Ashgrove Home Health Services Inc." }, { expected: "1098-E", from: "Student loan servicer" }] },
  { id: id(103), label: "Pérez Ramírez, Begoña", language: "es", link: { daysAgo: 7, uses: 3 },
    checklist: [{ id: id(304), expected: "W-2", from: "Brindlewood Bakery & Café", status: "received" }],
    lastSeason: [{ expected: "W-2", from: "Brindlewood Bakery & Café" }] },
  { id: id(104), label: "Fairbanks, Felix", language: "en", link: { daysAgo: 7, uses: 1 },
    checklist: [{ id: id(305), expected: "1099-MISC", from: "Juniper Hollow Transport Co.", status: "received" }],
    lastSeason: [{ expected: "1099-MISC", from: "Juniper Hollow Transport Co." }, { expected: "1099-NEC", from: "Granite Arch Transport Co." }] },
  { id: id(105), label: "Jiménez Galván, Lucía", language: "es", link: { daysAgo: 6, uses: 1 },
    checklist: [{ id: id(306), expected: "1098", from: "Orvella Home Lending Inc.", status: "received" }],
    lastSeason: [{ expected: "1098", from: "Orvella Home Lending Inc." }] },
  { id: id(106), label: "Pérez Márquez, Itzel", language: "es", link: { daysAgo: 5, uses: 1 },
    checklist: [{ id: id(307), expected: "1095-A", from: "Granite Arch Care Plan Inc.", status: "received" }],
    lastSeason: [{ expected: "1095-A", from: "Granite Arch Care Plan Inc." }] },
  { id: id(107), label: "Pemberton, Hannah", language: "en", link: null,
    checklist: [{ id: id(308), expected: "ID", from: null, status: "received" }],
    lastSeason: [] },
  { id: id(108), label: "Hernández Martínez, Noemí", language: "es", link: { daysAgo: 10, uses: 2 },
    checklist: [{ id: id(309), expected: "1099-INT", from: "Juniper Hollow Community Bank", status: "received" }],
    lastSeason: [{ expected: "1099-INT", from: "Juniper Hollow Community Bank" }] },
  { id: id(109), label: "Nguyen, Ivy", language: "en", link: { daysAgo: 4, uses: 1 },
    checklist: [{ id: id(310), expected: "SSA-1099", from: "Social Security Administration", status: "received" }],
    lastSeason: [{ expected: "SSA-1099", from: "Social Security Administration" }] },
  { id: id(110), label: "Ramírez, María", language: "es", link: { daysAgo: 6, uses: 0 },
    checklist: [],
    lastSeason: [{ expected: "1099-R", from: "Juniper Hollow IRA Custodial Services LLC" }, { expected: "SSA-1099", from: "Social Security Administration" }] },
  { id: id(111), label: "Ibáñez Rodríguez, Raúl", language: "es", link: null,
    checklist: [{ id: id(311), expected: "1099-NEC", from: "Granite Arch Transport Co.", status: "requested" }],
    lastSeason: [{ expected: "1099-NEC", from: "Granite Arch Transport Co." }] },
];

/**
 * One document per scenario the desk must handle: the two reads differ (w2-001 box 2), a group row only one read
 * saw (w2-004), a failed wage check (w2-050 box 4), an amount that is not an amount (1099-MISC box 6), a box the
 * reader could not read (1098 box 2), a refused read (1095-A: manual entry), a refused classification (an ID of
 * unknown type: manual entry), a clean read (1099-INT) and a failed SSA check.
 */
export const SEED_DOCUMENTS: SeedDocument[] = [
  { id: id(201), clientId: id(101), checklistItemId: id(301), file: "w2-001.photo-1.jpg", minutesAgo: 20, source: "client_link" },
  { id: id(202), clientId: id(102), checklistItemId: id(303), file: "w2-004.photo-1.jpg", minutesAgo: 45, source: "client_link" },
  { id: id(203), clientId: id(103), checklistItemId: id(304), file: "w2-050.photo-1.jpg", minutesAgo: 70, source: "front_desk" },
  { id: id(204), clientId: id(104), checklistItemId: id(305), file: "1099misc-001.photo-1.jpg", minutesAgo: 120, source: "client_link" },
  { id: id(205), clientId: id(105), checklistItemId: id(306), file: "1098-001.photo-2.jpg", minutesAgo: 180, source: "staff_upload" },
  { id: id(206), clientId: id(106), checklistItemId: id(307), file: "1095a-002.photo-1.jpg", minutesAgo: 240, source: "client_link" },
  { id: id(207), clientId: id(107), checklistItemId: id(308), file: "id-002.photo-2.jpg", minutesAgo: 300, source: "front_desk" },
  { id: id(208), clientId: id(108), checklistItemId: id(309), file: "1099int-001.photo-1.jpg", minutesAgo: 26 * 60, source: "client_link" },
  { id: id(209), clientId: id(109), checklistItemId: id(310), file: "ssa1099-019.photo-1.jpg", minutesAgo: 30 * 60, source: "new_client_form" },
];

export const SEED_OFFICE = { slug: "demo", name: "Sample Tax Office" } as const;

/** The repository root: the nearest folder up from here or the working directory that holds pnpm-workspace.yaml. */
export function repoRoot(start: string = process.cwd()): string {
  // Read at run time from the checkout, not bundled: tell Turbopack not to trace these paths.
  let dir = resolve(/*turbopackIgnore: true*/ start);
  for (;;) {
    if (existsSync(join(/*turbopackIgnore: true*/ dir, "pnpm-workspace.yaml"))) return dir;
    const up = dirname(dir);
    if (up === dir) throw new Error("repository root not found");
    dir = up;
  }
}

export interface SeedRead {
  file: string;
  bytes: Uint8Array;
  mimeType: string;
  result: ExtractResult;
}

/** Reads every seed document through the reader, replay only (recorded and synthetic replies). */
export async function readSeeds(root: string = repoRoot()): Promise<Map<string, SeedRead>> {
  const samples = join(/*turbopackIgnore: true*/ root, "tests", "fixtures", "forms", "samples");
  const recordings = join(/*turbopackIgnore: true*/ root, "packages", "extract", "recordings");
  const { extract, loadFile, replayTransport } = await loadReader();
  const transport = replayTransport([recordings, join(/*turbopackIgnore: true*/ recordings, "synthetic")]);
  const out = new Map<string, SeedRead>();
  for (const doc of SEED_DOCUMENTS) {
    const file = loadFile(join(/*turbopackIgnore: true*/ samples, doc.file));
    // No logger: the reader logs nothing unless asked, and never values.
    const result = await extract(file, { transport, logger: undefined });
    out.set(doc.file, { file: doc.file, bytes: new Uint8Array(readFileSync(join(/*turbopackIgnore: true*/ samples, doc.file))), mimeType: file.mimeType, result });
  }
  return out;
}
