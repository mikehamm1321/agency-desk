// The pipeline on recorded replies. These recordings are synthetic (see recordings/synthetic/README.md): they prove
// the pipeline, the comparison and the error paths, not the reader's quality.
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sameValue } from "../src/compare.ts";
import { loadFile } from "../src/files.ts";
import { extract, type ExtractResult } from "../src/pipeline.ts";
import { replayTransport, ReplayMissingError, Recording, SYNTHETIC_DIR } from "../src/transport.ts";
import { fields, type FieldFlag, type ReadValues } from "../src/values.ts";
import { inputFiles, partsOf, SAMPLES_DIR, sampleIndex } from "./helpers.ts";
import { makeSynthetic, SCENARIOS } from "./tools/make-synthetic.ts";

const transport = replayTransport([SYNTHETIC_DIR]);
const run = (name: string) => extract(loadFile(join(SAMPLES_DIR, name)), { transport });
const docs = sampleIndex();

function expectValues(got: Omit<ReadValues, "unreadable"> | null, want: ReadValues, ignore: string[] = []) {
  expect(got).not.toBeNull();
  const g = new Map(fields({ ...(got as ReadValues), unreadable: [] }).map((f) => [f.path, f.value]));
  for (const f of fields(want)) {
    if (ignore.includes(f.path)) continue;
    expect(sameValue(f.kind, g.get(f.path) ?? null, f.value), f.path).toBe(true);
  }
}
const flagsOf = (r: ExtractResult) => (r.documents[0] as { flags: Record<string, FieldFlag[]> }).flags;

describe("every sample form type, from its PDF", () => {
  const types = [...new Set(docs.flatMap((d) => d.forms))].sort();
  it("covers all 14 form types in the samples", () => {
    expect(types).toHaveLength(14);
  });
  for (const doc of docs) {
    it(`${doc.id} (${doc.forms.join(", ")}) reads back its expected values`, async () => {
      const r = await run(`${doc.id}.pdf`);
      const parts = partsOf(doc.id);
      expect(r.status).toBe("read");
      expect(r.documents).toHaveLength(parts.length);
      for (const [i, part] of parts.entries()) {
        const d = r.documents[i];
        expect(d?.formType).toBe(part.read.formType);
        expect(d?.status).toBe("needs_check");
        if (SCENARIOS[`${doc.id}.pdf`] !== "read2_served_by_fallback") expectValues(d?.values ?? null, part.read);
        // Clean documents carry no flags; a trap document carries exactly its failed check.
        const flagged = Object.entries(d?.flags ?? {});
        if (part.trap) expect(flagged.map(([, l]) => l)).toEqual([["check_failed"]]);
        else expect(flagged).toEqual([]);
        expect(r.usage.calls).toBe(1 + 2 * parts.length);
      }
    });
  }
});

describe("photos", () => {
  it("every photo of every sample replays", async () => {
    let n = 0;
    for (const doc of docs) {
      for (const name of inputFiles(doc).filter((f) => f.endsWith(".jpg"))) {
        const r = await run(name);
        if (SCENARIOS[name] === "classify_refusal") continue;
        expect(r.classification?.pages, name).toHaveLength(1);
        expect(r.documents[0]?.formType, name).toBe(doc.forms[0]);
        n++;
      }
    }
    expect(n).toBeGreaterThan(30);
  });
  it("a two-up W-2 is one form, read once", async () => {
    const r = await run("w2-004.pdf");
    expect(r.classification?.pages[0]?.copies).toBe(2);
    expect(r.documents).toHaveLength(1);
  });
});

describe("scenarios", () => {
  it("a wrong second read flags reads_disagree on that field only, and keeps read 1's value", async () => {
    const r = await run("w2-001.photo-1.jpg");
    expect(flagsOf(r)).toEqual({ box2: ["reads_disagree"] });
    expectValues(r.documents[0]?.values ?? null, (partsOf("w2-001")[0] as { read: ReadValues }).read);
  });
  it("a group row only one read saw flags that row's fields", async () => {
    const r = await run("w2-004.photo-1.jpg");
    const keys = Object.keys(flagsOf(r));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((k) => k.startsWith("box14a."))).toBe(true);
  });
  it("fields the reader marks unreadable are flagged", async () => {
    const r = await run("1098-001.photo-2.jpg");
    expect(flagsOf(r)).toEqual({ box2: ["unreadable"] });
  });
  it("an amount that does not parse is flagged not_parsed and kept as printed", async () => {
    const r = await run("1099misc-001.photo-1.jpg");
    const f = flagsOf(r);
    const [path, list] = Object.entries(f)[0] as [string, FieldFlag[]];
    expect(list).toEqual(["not_parsed"]);
    expect(String(r.documents[0]?.values?.boxes[path])).toMatch(/O/);
  });
  it("two reads that agree on a wrong value are not flagged (the silent error the evaluation counts)", async () => {
    const r = await run("1099int-002.photo-1.jpg");
    expect(flagsOf(r)).toEqual({});
    const want = (partsOf("1099int-002")[0] as { read: ReadValues }).read.boxes.box1;
    expect(r.documents[0]?.values?.boxes.box1).not.toBe(want);
  });
  it("max_tokens retries once with more room", async () => {
    const r = await run("1099r-001.photo-2.jpg");
    expect(r.documents[0]?.status).toBe("needs_check");
    expect(r.usage.calls).toBe(4); // classify, read 1 cut off, read 1 again, read 2
    expectValues(r.documents[0]?.values ?? null, (partsOf("1099r-001")[0] as { read: ReadValues }).read);
  });
  it("a reply served by the fallback model is read from after its fallback block", async () => {
    const r = await run("1099k-001.pdf");
    expect(r.documents[0]?.status).toBe("needs_check");
    expect(flagsOf(r)).toEqual({});
  });
  it("a refused read sends the form to manual entry", async () => {
    const r = await run("1095a-002.photo-1.jpg");
    expect(r.status).toBe("manual");
    expect(r.documents[0]).toMatchObject({ status: "manual", reason: "read2_refusal", values: null });
  });
  it("a refused classification sends the file to manual entry", async () => {
    const r = await run("id-002.photo-2.jpg");
    expect(r).toMatchObject({ status: "manual", reason: "classify_refusal", documents: [] });
  });
  it("tax ID fields are listed for the caller to encrypt", async () => {
    const r = await run("w2-050.pdf");
    expect(r.documents[0]?.tinFields).toEqual(["employeeTin", "employerEin"]);
  });
});

describe("the replay layer", () => {
  it("a missing recording fails, never calls the API", async () => {
    const empty = mkdtempSync(join(tmpdir(), "extract-empty-"));
    await expect(extract(loadFile(join(SAMPLES_DIR, "w2-001.pdf")), { transport: replayTransport([empty]) })).rejects.toBeInstanceOf(ReplayMissingError);
  });
  it("every synthetic recording is labelled synthetic and well formed", () => {
    const files = readdirSync(SYNTHETIC_DIR).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(150);
    for (const f of files) {
      const rec = Recording.parse(JSON.parse(readFileSync(join(SYNTHETIC_DIR, f), "utf8")));
      expect(rec.synthetic).toBe(true);
      expect(rec.message.id).toMatch(/^msg_synthetic_/);
      expect(`${rec.key}.json`).toBe(f);
    }
  });
  it("the synthetic recordings match the current prompts, schemas and pipeline (regenerate if this fails)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "extract-synth-"));
    await makeSynthetic(dir);
    const fresh = readdirSync(dir).sort();
    const committed = readdirSync(SYNTHETIC_DIR).filter((f) => f.endsWith(".json")).sort();
    expect(fresh).toEqual(committed);
    for (const f of fresh) expect(readFileSync(join(dir, f), "utf8"), f).toBe(readFileSync(join(SYNTHETIC_DIR, f), "utf8"));
  }, 60_000);
});
