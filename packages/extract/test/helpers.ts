// Shared by the tests and the synthetic-recording generator: where the samples are and what they expect.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readParts, type ExpectedFile } from "../../../tools/formgen/src/expected.ts";
import type { ExpectedPart } from "../src/score.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(HERE, "..", "..", "..");
export const SAMPLES_DIR = join(REPO_ROOT, "tests", "fixtures", "forms", "samples");

export interface SampleDoc {
  id: string;
  forms: string[];
  trap: string | null;
  tags: string[];
  files: string[];
}

export function sampleIndex(dir: string = SAMPLES_DIR): SampleDoc[] {
  return (JSON.parse(readFileSync(join(dir, "index.json"), "utf8")) as { documents: SampleDoc[] }).documents;
}

export function expectedOf(id: string, dir: string = SAMPLES_DIR): ExpectedFile {
  return JSON.parse(readFileSync(join(dir, `${id}.expected.json`), "utf8")) as ExpectedFile;
}

export function partsOf(id: string, dir: string = SAMPLES_DIR): ExpectedPart[] {
  return readParts(expectedOf(id, dir)) as unknown as ExpectedPart[];
}

/** The input files of a document: its PDF and its photos (never the expected file). */
export function inputFiles(doc: SampleDoc): string[] {
  return doc.files.filter((f) => !f.endsWith(".json"));
}

/** For a photo, the page of the PDF it shows; a PDF is all its pages. */
export function photoPage(id: string, file: string, dir: string = SAMPLES_DIR): number {
  const meta = expectedOf(id, dir).meta;
  return meta.photos.find((p) => p.file === file)?.page ?? 1;
}

export type { ExpectedPart };

export function listRecordings(dir: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".json"));
}
