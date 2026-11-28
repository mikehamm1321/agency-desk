// Official IRS fillable PDFs, downloaded once into <repo>/.cache/irs/ (gitignored) and pinned by sha256 in
// tools/formgen/irs-manifest.json. A changed file (the IRS revised the form) fails loudly: re-check the field map
// against the new revision, then refresh the manifest with `gen --write-manifest`.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FORM_MAPS } from "./maps.ts";

export const TOOL_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const REPO_ROOT = join(TOOL_DIR, "..", "..");
export const CACHE_DIR = join(REPO_ROOT, ".cache", "irs");
export const MANIFEST_PATH = join(TOOL_DIR, "irs-manifest.json");
export const IRS_BASE = "https://www.irs.gov/pub/irs-pdf/";

export interface ManifestEntry {
  form: string;
  file: string;
  url: string;
  sha256: string;
  bytes: number;
  revision: string;
  recipientCopyPage: number;
}

export function readManifest(): ManifestEntry[] {
  return JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as ManifestEntry[];
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

function download(file: string): void {
  mkdirSync(CACHE_DIR, { recursive: true });
  // curl honours the proxy settings of the environment; Node's fetch does not.
  execFileSync("curl", ["-sSfL", "--retry", "2", "-o", join(CACHE_DIR, `${file}.pdf`), `${IRS_BASE}${file}.pdf`], { stdio: "pipe" });
}

const loaded = new Map<string, Uint8Array>();

/** Bytes of one official PDF, downloading it if needed and checking it against the manifest. */
export function templateBytes(file: string): Uint8Array {
  const hit = loaded.get(file);
  if (hit) return hit;
  const path = join(CACHE_DIR, `${file}.pdf`);
  if (!existsSync(path)) download(file);
  const bytes = new Uint8Array(readFileSync(path));
  const entry = readManifest().find((e) => e.file === file);
  if (!entry) throw new Error(`${file}.pdf is not in irs-manifest.json`);
  if (sha256(bytes) !== entry.sha256) {
    throw new Error(`${file}.pdf does not match irs-manifest.json (the IRS may have revised it). Re-check src/irs/maps.ts, then run gen --write-manifest.`);
  }
  loaded.set(file, bytes);
  return bytes;
}

/** Rewrites irs-manifest.json from the files in .cache/irs (downloading missing ones). */
export function writeManifest(): ManifestEntry[] {
  const entries = Object.values(FORM_MAPS).map((m) => {
    const path = join(CACHE_DIR, `${m.file}.pdf`);
    if (!existsSync(path)) download(m.file);
    const bytes = readFileSync(path);
    return {
      form: m.type, file: m.file, url: `${IRS_BASE}${m.file}.pdf`, sha256: sha256(bytes), bytes: bytes.length,
      revision: m.revision, recipientCopyPage: m.page + 1,
    };
  });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(entries, null, 2)}\n`);
  return entries;
}
