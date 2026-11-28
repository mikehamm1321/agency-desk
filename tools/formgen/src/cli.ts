// pnpm -C tools/formgen gen --seed 1 --out tests/fixtures/forms [--samples] [--only id,id] [--no-photos] [--jobs N]
// pnpm -C tools/formgen gen --write-manifest      (refresh irs-manifest.json after checking a new IRS revision)
// Relative --out paths are taken from the repository root. Prints a short summary (20 lines or fewer).
import { isAbsolute, join, relative } from "node:path";
import { generate } from "./generate.ts";
import { REPO_ROOT, writeManifest } from "./irs/templates.ts";
import type { ReadType } from "./types.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const has = (name: string) => process.argv.includes(`--${name}`);

async function main(): Promise<void> {
  if (has("write-manifest")) {
    const entries = writeManifest();
    console.log(`irs-manifest.json: ${entries.length} forms`);
    return;
  }
  const seed = Number(arg("seed") ?? "1");
  if (!Number.isInteger(seed)) throw new Error("--seed must be an integer");
  const outArg = arg("out") ?? (has("samples") ? "tests/fixtures/forms/samples" : "tests/fixtures/forms");
  const outDir = isAbsolute(outArg) ? outArg : join(REPO_ROOT, outArg);
  const started = Date.now();
  const { results } = await generate({
    seed, outDir, samples: has("samples"), only: arg("only")?.split(",").filter(Boolean), photos: !has("no-photos"),
    jobs: arg("jobs") ? Number(arg("jobs")) : undefined,
  });
  const perType = new Map<ReadType, number>();
  let traps = 0, photos = 0;
  for (const r of results) {
    const e = r.expected;
    const types = "forms" in e ? e.forms.map((f) => f.formType) : [e.formType];
    for (const t of types) perType.set(t, (perType.get(t) ?? 0) + 1);
    if ("forms" in e ? e.forms.some((f) => f.trap) : e.trap) traps++;
    photos += e.meta.photos.length;
  }
  console.log(`formgen seed ${seed}: ${results.length} documents, ${photos} photos, ${traps} traps -> ${relative(REPO_ROOT, outDir) || "."}`);
  console.log([...perType].map(([t, n]) => `${t} ${n}`).join(", "));
  console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().catch((e: unknown) => {
  console.error(`formgen failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
