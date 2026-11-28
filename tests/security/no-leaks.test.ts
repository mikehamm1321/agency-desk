// AD-044: no full tax ID number leaves the hand-off. Every committed sample (PDF and photos) goes through the reader
// on its recorded replies, then the data sheet (buildSheet), its CSV, its PDF (text via pdftotext, and the raw bytes),
// the fill payload without includeTins, and the tax desk's own served sheet files (lib/tax-desk/sheet.ts), while
// console, stdout and stderr are captured and the reader logs with EXTRACT_LOG=1. No sample's full SSN or EIN (from
// its expected file, and from what the reader returned) may appear in any of it. Only the last four may.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FORM_SPECS } from "../../packages/core/src/index.ts";
import { buildSheet, fillPayload, sheetCsv, sheetPdf, type HandoffDocument } from "../../packages/crosslink/src/index.ts";
import { extract, fields, loadFile, replayTransport, SYNTHETIC_DIR, type ExtractResult } from "../../packages/extract/src/index.ts";
import { sheetFile } from "../../apps/web/src/lib/tax-desk/sheet.ts";
import type { HandoffSource } from "../../apps/web/src/lib/tax-desk/types.ts";
import { REPO_ROOT } from "./inventory.ts";

const SAMPLES = join(REPO_ROOT, "tests", "fixtures", "forms", "samples");

interface SampleDoc { id: string; forms: string[]; files: string[] }
const docs = (JSON.parse(readFileSync(join(SAMPLES, "index.json"), "utf8")) as { documents: SampleDoc[] }).documents;

type Read = { formType: keyof typeof FORM_SPECS; taxYear: string | null; corrected: boolean; boxes: Record<string, unknown>; groups: Record<string, Array<Record<string, unknown>>> };

/** The forms of an expected file: one form, or several under "forms". */
function readsOf(id: string): Read[] {
  const file = JSON.parse(readFileSync(join(SAMPLES, `${id}.expected.json`), "utf8")) as Read & { forms?: Read[] };
  return file.forms ?? [file];
}

/** Full tax ID numbers in a read: every box of kind tin, and the SSA claim number (an SSN plus a letter). */
function tinsIn(read: Read): string[] {
  const out: string[] = [];
  for (const f of fields({ ...read, unreadable: [] } as Parameters<typeof fields>[0])) {
    if (f.kind === "tin" && typeof f.value === "string") out.push(f.value);
  }
  if (read.formType === "SSA-1099" && typeof read.boxes.claimNumber === "string") out.push(read.boxes.claimNumber);
  return out.filter((t) => t.replace(/\D/g, "").length >= 9);
}

/** The first full tax ID that appears in text (dashed, plain, or with spaces or dashes anywhere), as its last four. */
function leak(text: string, tins: readonly string[]): string | null {
  const squashed = text.replace(/[\s\u00a0-]/g, "");
  for (const t of tins) if (squashed.includes(t.replace(/\D/g, "").slice(0, 9))) return `…${t.replace(/\D/g, "").slice(5, 9)}`;
  return null;
}

const pdfText = (bytes: Uint8Array) => execFileSync("pdftotext", ["-enc", "UTF-8", "-", "-"], { input: Buffer.from(bytes) }).toString("utf8");

// Everything written to the console, stdout or stderr while the samples run.
let captured = "";
const restore: Array<() => void> = [];
const savedLog = process.env.EXTRACT_LOG;

beforeAll(() => {
  process.env.EXTRACT_LOG = "1"; // the reader's default logger writes its lines to stderr: capture them too
  for (const m of ["log", "info", "warn", "error", "debug", "trace"] as const) {
    const orig = console[m];
    console[m] = (...args: unknown[]) => { captured += `${args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")}\n`; };
    restore.push(() => { console[m] = orig; });
  }
  for (const stream of [process.stdout, process.stderr]) {
    const orig = stream.write.bind(stream);
    stream.write = ((chunk: unknown) => { captured += typeof chunk === "string" ? chunk : Buffer.from(chunk as Uint8Array).toString("utf8"); return true; }) as typeof stream.write;
    restore.push(() => { stream.write = orig; });
  }
});

afterAll(() => {
  for (const r of restore.reverse()) r();
  if (savedLog === undefined) delete process.env.EXTRACT_LOG;
  else process.env.EXTRACT_LOG = savedLog;
});

const transport = replayTransport([SYNTHETIC_DIR]);
const OFFICE = { slug: "demo", name: "Sample Office" };

describe("no full tax ID in any output or log", () => {
  it("the samples hold tax IDs to hunt for", () => {
    const all = docs.flatMap((d) => readsOf(d.id).flatMap(tinsIn));
    expect(docs.length).toBeGreaterThanOrEqual(30);
    expect(all.length).toBeGreaterThanOrEqual(50);
    // Every tax form carries at least one; ID cards carry none.
    const without = docs.filter((d) => !readsOf(d.id).some((r) => tinsIn(r).length > 0)).map((d) => d.forms.join("+"));
    expect([...new Set(without)]).toEqual(without.length ? ["ID"] : []);
  });

  for (const doc of docs) {
    it(`${doc.id}: reader replay, sheet, CSV, PDF, fill payload and logs`, async () => {
      const expectedTins = readsOf(doc.id).flatMap(tinsIn);
      const inputs = doc.files.filter((f) => !f.endsWith(".json"));
      expect(inputs.length).toBeGreaterThan(0);
      let outputs = 0;
      for (const name of inputs) {
        captured += `\n[${name}]\n`;
        const result: ExtractResult = await extract(loadFile(join(SAMPLES, name)), { transport });
        // What the reader returned may differ from the expected file (a misread): hunt for those numbers as well.
        const tins = [...expectedTins];
        const handoff: HandoffDocument[] = [];
        for (const d of result.documents) {
          if (!d.values) continue;
          const read = d.values as unknown as Read;
          tins.push(...tinsIn(read));
          handoff.push({ formType: read.formType, taxYear: read.taxYear, corrected: read.corrected, boxes: read.boxes as HandoffDocument["boxes"],
            groups: read.groups as HandoffDocument["groups"], flags: d.flags, checkedBy: "Ana Preparer", checkedAt: "2027-02-03T17:20:00Z" });
        }
        for (const h of handoff) {
          const sheet = buildSheet(h);
          expect(sheet.revealed).toBe(false);
          expect(leak(JSON.stringify(sheet.rows), tins), `${name}: sheet rows`).toBeNull();
          expect(leak(JSON.stringify(sheet), tins), `${name}: sheet`).toBeNull();
          expect(leak(sheetCsv(sheet), tins), `${name}: CSV`).toBeNull();
          const pdf = await sheetPdf(sheet, { language: "en", office: OFFICE.name, client: "Sample, Client" });
          expect(leak(pdfText(pdf), tins), `${name}: PDF text`).toBeNull();
          expect(leak(Buffer.from(pdf).toString("latin1"), tins), `${name}: PDF bytes`).toBeNull();
          const es = await sheetPdf(sheet, { language: "es", office: OFFICE.name, client: "Sample, Client" });
          expect(leak(pdfText(es), tins), `${name}: PDF text (es)`).toBeNull();
          const payload = fillPayload(h);
          expect(payload.includesTins).toBe(false);
          expect(leak(JSON.stringify(payload), tins), `${name}: fill payload`).toBeNull();

          // The tax desk's own sheet download (GET /desk/tax/api/doc/<id>/sheet) builds its files here.
          const src: HandoffSource = {
            formType: h.formType, values: { formType: h.formType, taxYear: h.taxYear, corrected: h.corrected, boxes: h.boxes, groups: h.groups },
            flags: (h.flags ?? {}) as HandoffSource["flags"], client: { id: "c1", label: "Sample, Client", language: "en" }, office: OFFICE,
            issuer: null, checkedByName: "Ana Preparer", checkedAt: "2027-02-03T17:20:00Z",
          };
          for (const format of ["csv", "pdf"] as const) {
            const file = await sheetFile(src, format, "en");
            const text = format === "pdf" ? pdfText(file.bytes) : new TextDecoder().decode(file.bytes);
            expect(leak(text, tins), `${name}: desk sheet ${format}`).toBeNull();
            expect(leak(Buffer.from(file.bytes).toString("latin1"), tins), `${name}: desk sheet ${format} bytes`).toBeNull();
            expect(leak(file.fileName, tins), `${name}: desk sheet file name`).toBeNull();
          }
          outputs++;
        }
        // A file that was not read (a refusal sends it to manual entry) must not leak either.
        expect(leak(captured, tins), `${name}: captured console, stdout, stderr and reader logs`).toBeNull();
      }
      expect(outputs, `${doc.id}: at least one input was read and handed off`).toBeGreaterThan(0);
      // Several forms at once (a client's whole season) as one payload and one CSV.
      const all = readsOf(doc.id).map((r) => ({ ...r, checkedBy: "Ana Preparer", checkedAt: "2027-02-03T17:20:00Z" }) as unknown as HandoffDocument);
      expect(leak(JSON.stringify(fillPayload(all)), expectedTins)).toBeNull();
      expect(leak(sheetCsv(all.map((h) => buildSheet(h))), expectedTins)).toBeNull();
    }, 60_000);
  }

  it("the reader did log (the capture works), and only the last four of any tax ID appear", () => {
    expect(captured).toMatch(/"event":"/);
    const all = docs.flatMap((d) => readsOf(d.id).flatMap(tinsIn));
    expect(leak(captured, all)).toBeNull();
  });

  it("the hunt itself finds a planted full tax ID in every shape", () => {
    const t = readsOf(docs[0]!.id).flatMap(tinsIn)[0]!;
    const d = t.replace(/\D/g, "").slice(0, 9);
    for (const shape of [t, d, `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`, `${d.slice(0, 2)}-${d.slice(2)}`, `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5)}`]) {
      expect(leak(`x,${shape},y`, [t])).not.toBeNull();
    }
    expect(leak(`XXX-XX-${d.slice(5)}`, [t])).toBeNull();
  });

  it("control: the same hunt does find the numbers when a caller asks for them (reveal, includeTins)", () => {
    const read = readsOf(docs.find((x) => x.forms[0] === "W-2")!.id)[0]!;
    const h = read as unknown as HandoffDocument;
    const tins = tinsIn(read);
    expect(tins.length).toBeGreaterThan(0);
    expect(leak(sheetCsv(buildSheet(h, { reveal: true })), tins)).not.toBeNull();
    expect(leak(JSON.stringify(fillPayload(h, { includeTins: true })), tins)).not.toBeNull();
  });
});
