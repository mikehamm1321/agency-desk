import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { readParts } from "../src/expected.ts";
import { generateDocument } from "../src/generate.ts";
import { apply, homography } from "../src/photo.ts";
import { buildPlan } from "../src/plan.ts";

const dir = mkdtempSync(join(tmpdir(), "formgen-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const plans = buildPlan(1);

describe("homography", () => {
  it("maps the four corners where asked", () => {
    const from: Array<[number, number]> = [[0, 0], [100, 0], [100, 50], [0, 50]];
    const to: Array<[number, number]> = [[10, 5], [110, 12], [104, 70], [3, 61]];
    const h = homography(from, to);
    from.forEach((p, i) => {
      const [x, y] = apply(h, p);
      expect(x).toBeCloseTo(to[i]![0], 6);
      expect(y).toBeCloseTo(to[i]![1], 6);
    });
  });
});

describe.each(["w2-004", "1099nec-002", "ssa1099-001", "id-001", "multi-002"])("document %s", (id) => {
  it("writes a clean PDF whose text holds the expected values, and photos that keep every filled box", async () => {
    const doc = plans.find((d) => d.id === id)!;
    const r = await generateDocument(1, doc, dir, { photos: true });
    expect(r.files).toContain(`${id}.pdf`);
    const pdfText = execFileSync("pdftotext", ["-layout", join(dir, `${id}.pdf`), "-"]).toString();
    for (const part of readParts(r.expected)) {
      const b = part.read.boxes;
      for (const k of ["box1", "box3", "box1a", "recipientTin", "employeeTin", "fullName"]) {
        const v = b[k];
        if (typeof v === "string") expect(pdfText, `${id} ${k}`).toContain(v.split("\n")[0]);
      }
    }
    expect(r.expected.meta.photos.length).toBe(doc.photos);
    for (const p of r.expected.meta.photos) {
      const meta = await sharp(readFileSync(join(dir, p.file))).metadata();
      expect(meta.format).toBe("jpeg");
      expect([meta.width, meta.height]).toEqual([p.width, p.height]);
      expect(Math.abs(p.tiltDeg)).toBeGreaterThanOrEqual(1);
      expect(Math.abs(p.tiltDeg)).toBeLessThanOrEqual(8);
      expect(p.quality).toBeGreaterThanOrEqual(60);
      expect(p.quality).toBeLessThanOrEqual(85);
      const [x0, y0, x1, y1] = p.filledBox;
      expect(x0).toBeGreaterThanOrEqual(0);
      expect(y0).toBeGreaterThanOrEqual(0);
      expect(x1).toBeLessThanOrEqual(p.width);
      expect(y1).toBeLessThanOrEqual(p.height);
    }
  }, 60_000);
});

it("writes the same PDF bytes for the same seed", async () => {
  const doc = plans.find((d) => d.id === "1099int-001")!;
  const a = join(dir, "a"), b = join(dir, "b");
  for (const d of [a, b]) {
    execFileSync("mkdir", ["-p", d]);
    await generateDocument(1, doc, d, { photos: false });
  }
  expect(readFileSync(join(a, "1099int-001.pdf")).equals(readFileSync(join(b, "1099int-001.pdf")))).toBe(true);
  writeFileSync(join(dir, "done"), "");
}, 60_000);
