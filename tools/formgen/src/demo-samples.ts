// The demo's sample documents (AD-037): the made-up client Rosa Ejemplo's W-2, 1099-NEC and 1099-INT, filled on the
// official 2026 IRS forms with the values in apps/web/src/lib/upload/sample-values.ts and photographed the way a
// client would: a sheet on a table, slightly turned, soft light, a soft shadow under the paper. A small grey note in
// the bottom margin says it is a sample; nothing is stamped across the form.
// Run: node tools/formgen/src/demo-samples.ts   (writes apps/web/public/demo/*.jpg, prints one line per photo)
// Then rebuild the recorded replies: node apps/web/src/lib/upload/demo-recordings/build.ts
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { ISSUERS, ROSA, SAMPLE_READS, type SampleId } from "../../../apps/web/src/lib/upload/sample-values.ts";
import type { Party, Person } from "./fake.ts";
import { REPO_ROOT } from "./irs/templates.ts";
import { apply, homography, rasterize } from "./photo.ts";
import { renderDocument } from "./render.ts";
import { Rng } from "./rng.ts";
import { partyText, type Draft, type ReadOutput } from "./types.ts";

const OUT = join(REPO_ROOT, "apps", "web", "public", "demo");
const DPI = 180;

const FILES: Record<SampleId, string> = { w2: "w2.jpg", "1099-nec": "1099-nec.jpg", "1099-int": "1099-int.jpg" };

/** How each photo is taken: turn (degrees), how far the top edge leans away, where the light comes from. */
const SHOTS: Record<SampleId, { tilt: number; persp: number; light: number; seed: string }> = {
  w2: { tilt: -2.2, persp: 0.022, light: 0.35, seed: "w2" },
  "1099-nec": { tilt: 1.6, persp: 0.018, light: 2.4, seed: "nec" },
  "1099-int": { tilt: -1.2, persp: 0.02, light: 4.2, seed: "int" },
};

const rosa: Party = { name: `${ROSA.first} ${ROSA.last}`, street: ROSA.street, unit: ROSA.unit, city: ROSA.city, state: ROSA.state, zip: ROSA.zip, poBox: false, phone: "" };
const rosaName: Person = { first: ROSA.first, middle: "", last: ROSA.last, suffix: "", tags: [] };

function draftOf(id: SampleId): Draft {
  const read = SAMPLE_READS[id] as unknown as ReadOutput;
  const i = ISSUERS[id];
  const issuer: Party = { name: i.name, street: i.street, unit: i.unit, city: i.city, state: i.state, zip: i.zip, poBox: false, phone: i.phone };
  const key = id === "w2" ? "employerName" : "issuerName";
  // The filler prints the structured parties; they must say exactly what the expected read says.
  if (partyText(issuer, !!issuer.phone) !== read.boxes[key]) throw new Error(`${id}: issuer text differs from sample-values.ts`);
  const parties: Record<string, Party> = id === "w2" ? { employerName: issuer, employeeAddress: rosa } : { issuerName: issuer, recipientAddress: rosa };
  return { read, tags: [], parties, names: id === "w2" ? { employeeName: rosaName } : {} };
}

/** A white sheet around the form (the form's own margins plus paper), with the sample note in the bottom margin. */
async function sheet(png: Buffer): Promise<{ buf: Buffer; width: number; height: number }> {
  const meta = await sharp(png).metadata();
  const w = meta.width!, h = meta.height!;
  const side = Math.round(w * 0.035), top = Math.round(w * 0.03), bottom = Math.round(w * 0.06);
  const W = w + 2 * side, H = h + top + bottom;
  const size = Math.round(w * 0.0145);
  const note = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${bottom}">` +
    `<text x="${W - side}" y="${Math.round(bottom * 0.62)}" text-anchor="end" font-family="DejaVu Sans" font-size="${size}" fill="#8a8a86">` +
    "Sample document. Made-up names and numbers for the Agency Desk demo.</text></svg>",
  );
  const buf = await sharp(png)
    .flatten({ background: "#ffffff" })
    .extend({ top, bottom, left: side, right: side, background: "#ffffff" })
    .composite([{ input: note, left: 0, top: H - bottom }])
    .removeAlpha()
    .raw()
    .toBuffer();
  return { buf, width: W, height: H };
}

type Pt = [number, number];

/** The sheet lying on a table: turned, a little perspective, soft shadow, warm uneven light, slight softness. */
async function photograph(id: SampleId, png: Buffer): Promise<Buffer> {
  const shot = SHOTS[id];
  const rng = new Rng(`demo-photo/${shot.seed}`);
  const { buf: src, width: W, height: H } = await sheet(png);
  const Wc = Math.round(W * 1.12), Hc = Math.round(H * 1.2);
  const rad = (shot.tilt * Math.PI) / 180;
  const cx = Wc / 2, cy = Hc / 2 - H * 0.01;
  const scale = 0.94;
  const corners: Pt[] = [[0, 0], [W, 0], [W, H], [0, H]];
  const dst = corners.map(([x, y]): Pt => {
    let dx = (x - W / 2) * scale;
    const dy = (y - H / 2) * scale;
    dx *= y === 0 ? 1 - shot.persp : 1 + shot.persp / 3;
    return [cx + dx * Math.cos(rad) - dy * Math.sin(rad), cy + dx * Math.sin(rad) + dy * Math.cos(rad)];
  });
  const h = homography(corners, dst);
  const inv = homography(corners.map((p) => apply(h, p)), corners);

  // The table: warm oak-brown with fine grain along x and faint noise.
  const table = Buffer.alloc(Wc * Hc * 3);
  let seed = rng.int(1, 2 ** 31 - 2);
  const grain = Array.from({ length: Hc }, (_, y) => Math.sin(y * 0.021 + Math.sin(y * 0.004) * 5) * 4 + Math.sin(y * 0.09 + 1.3) * 1.5);
  for (let y = 0; y < Hc; y++) {
    for (let x = 0; x < Wc; x++) {
      seed = (seed * 48271) % 2147483647;
      const n = (seed / 2147483647 - 0.5) * 8 + (grain[y] as number) + Math.sin(x * 0.003 + y * 0.001) * 3;
      const o = (y * Wc + x) * 3;
      table[o] = 142 + n;
      table[o + 1] = 108 + n * 0.85;
      table[o + 2] = 78 + n * 0.7;
    }
  }
  // The paper's shadow: the sheet's outline, blurred, a little down and to the right.
  const outline = `<svg xmlns="http://www.w3.org/2000/svg" width="${Wc}" height="${Hc}"><rect width="100%" height="100%" fill="#000"/><polygon points="${dst.map(([x, y]) => `${(x + W * 0.006).toFixed(1)},${(y + H * 0.012).toFixed(1)}`).join(" ")}" fill="#fff"/></svg>`;
  const shadow = await sharp(Buffer.from(outline)).blur(Math.max(4, W * 0.012)).greyscale().raw().toBuffer({ resolveWithObject: true });
  const sch = shadow.info.channels;

  const out = Buffer.alloc(Wc * Hc * 3);
  const ux = Math.cos(shot.light), uy = Math.sin(shot.light);
  const proj = [[0, 0], [Wc, 0], [Wc, Hc], [0, Hc]].map(([x, y]) => (x as number) * ux + (y as number) * uy);
  const pmin = Math.min(...proj), pspan = Math.max(...proj) - pmin;
  const [h0, h1, h2, h3, h4, h5, h6, h7] = inv as [number, number, number, number, number, number, number, number];
  const tint = [1.0, 0.982, 0.95];
  for (let y = 0; y < Hc; y++) {
    for (let x = 0; x < Wc; x++) {
      const g = ((x * ux + y * uy) - pmin) / pspan;
      const dxv = x / Wc - 0.5, dyv = y / Hc - 0.5;
      const light = (1 - 0.16 * g * g * (3 - 2 * g)) * (1 - 0.28 * (dxv * dxv + dyv * dyv));
      const w = h6 * x + h7 * y + 1;
      const sx = (h0 * x + h1 * y + h2) / w, sy = (h3 * x + h4 * y + h5) / w;
      const o = (y * Wc + x) * 3;
      if (sx >= 0 && sy >= 0 && sx < W - 1 && sy < H - 1) {
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy;
        const i00 = (iy * W + ix) * 3, i10 = i00 + 3, i01 = i00 + W * 3, i11 = i01 + 3;
        for (let c = 0; c < 3; c++) {
          const v = (src[i00 + c] as number) * (1 - fx) * (1 - fy) + (src[i10 + c] as number) * fx * (1 - fy)
            + (src[i01 + c] as number) * (1 - fx) * fy + (src[i11 + c] as number) * fx * fy;
          // Paper is never pure white in a photo.
          out[o + c] = Math.max(0, Math.min(255, v * 0.97 * (tint[c] as number) * light));
        }
      } else {
        const s = (shadow.data[(y * Wc + x) * sch] as number) / 255;
        for (let c = 0; c < 3; c++) out[o + c] = Math.max(0, Math.min(255, (table[o + c] as number) * light * (1 - 0.5 * s)));
      }
    }
  }
  return sharp(out, { raw: { width: Wc, height: Hc, channels: 3 } })
    .blur(0.45)
    .resize({ width: 1400 })
    .modulate({ saturation: 0.95 })
    .jpeg({ quality: 78, chromaSubsampling: "4:2:0", mozjpeg: true })
    .toBuffer();
}

async function main(): Promise<void> {
  for (const id of Object.keys(FILES) as SampleId[]) {
    const draft = draftOf(id);
    const rendered = await renderDocument([{ type: draft.read.formType, flags: { style: "comma" }, copies: 1 }], [draft], new Rng(`demo/${id}`));
    const page = rendered.pages[0]!;
    const png = await rasterize(rendered.pdf, page.page, page.height, page.region, DPI);
    const jpeg = await photograph(id, png);
    await writeFile(join(OUT, FILES[id]), jpeg);
    console.log(`${FILES[id]}: ${(jpeg.length / 1024).toFixed(0)} KB`);
  }
}

main().catch((e: unknown) => {
  console.error(`demo samples failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
