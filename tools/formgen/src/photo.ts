// Phone-photo variants: rasterize the page with pdftoppm (poppler), then warp it like a hand-held phone shot
// (tilt, perspective), light it unevenly, blur it slightly, crop it and save it as a mid-quality JPEG.
// The crop may cut paper edges but never a filled box.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import type { Rect } from "./irs/fill.ts";
import type { Rng } from "./rng.ts";

const run = promisify(execFile);

export interface PhotoParams {
  page: number;
  tiltDeg: number;
  perspective: number;
  shadow: number;
  blur: number;
  quality: number;
  width: number;
  height: number;
  /** The filled boxes' bounding box in the JPEG (pixels: x0, y0, x1, y1); always inside the image. */
  filledBox: [number, number, number, number];
}

/** Renders one page region to PNG at `dpi`. Region is in PDF points of a page `pageHeight` points tall. */
export async function rasterize(pdf: Uint8Array, page: number, pageHeight: number, region: Rect, dpi: number): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "formgen-"));
  try {
    const src = join(dir, "in.pdf");
    await writeFile(src, pdf);
    const s = dpi / 72;
    const [x0, y0, x1, y1] = region;
    const args = ["-r", String(dpi), "-f", String(page), "-l", String(page), "-x", String(Math.round(x0 * s)), "-y", String(Math.round((pageHeight - y1) * s)),
      "-W", String(Math.round((x1 - x0) * s)), "-H", String(Math.round((y1 - y0) * s)), "-png", "-singlefile", src, join(dir, "out")];
    await run("pdftoppm", args);
    return await readFile(join(dir, "out.png"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

type Pt = [number, number];

/** 3x3 homography (row-major, h33 = 1) mapping each `from` point to the matching `to` point. */
export function homography(from: Pt[], to: Pt[]): number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i] as Pt;
    const [u, v] = to[i] as Pt;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs((A[r] as number[])[c] as number) > Math.abs((A[p] as number[])[c] as number)) p = r;
    [A[c], A[p]] = [A[p] as number[], A[c] as number[]];
    const pr = A[c] as number[];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const row = A[r] as number[];
      const f = (row[c] as number) / (pr[c] as number);
      for (let k = c; k < 9; k++) row[k] = (row[k] as number) - f * (pr[k] as number);
    }
  }
  return [...A.map((row, c) => (row[8] as number) / (row[c] as number)), 1];
}

export function apply(h: number[], [x, y]: Pt): Pt {
  const w = (h[6] as number) * x + (h[7] as number) * y + 1;
  return [((h[0] as number) * x + (h[1] as number) * y + (h[2] as number)) / w, ((h[3] as number) * x + (h[4] as number) * y + (h[5] as number)) / w];
}

const BACKGROUNDS: Array<[number, number, number]> = [[96, 70, 50], [128, 126, 122], [214, 210, 200], [60, 62, 70], [168, 140, 105]];

/**
 * Turns a clean page render into a phone photo. `keep` is the filled boxes' bounding box in the render's pixels.
 */
export async function phonePhoto(png: Buffer, keep: [number, number, number, number], rng: Rng, page: number): Promise<{ jpeg: Buffer; params: PhotoParams }> {
  const { data: src, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, ch = info.channels;
  const Wc = Math.round(W * 1.16), Hc = Math.round(H * 1.16);
  const tilt = rng.float(1, 8) * (rng.chance(0.5) ? 1 : -1);
  const persp = rng.float(0.01, 0.05);
  const vertical = rng.chance(0.6);
  const cx = Wc / 2 + rng.float(-0.02, 0.02) * Wc, cy = Hc / 2 + rng.float(-0.02, 0.02) * Hc;
  const jitter = () => rng.float(-0.006, 0.006) * W;
  const rad = (tilt * Math.PI) / 180;
  const corners: Pt[] = [[0, 0], [W, 0], [W, H], [0, H]];
  const pad = 6;
  let scale = rng.float(0.94, 1.04);
  let h: number[] = [];
  let kb: [number, number, number, number] = [0, 0, 0, 0];
  const jit = corners.map(() => [jitter(), jitter()] as Pt);
  for (let tries = 0; tries < 60; tries++) {
    const dst = corners.map(([x, y], i): Pt => {
      let dx = (x - W / 2) * scale, dy = (y - H / 2) * scale;
      if (vertical) dx *= y === 0 ? 1 - persp : 1 + persp / 3;
      else dy *= x === 0 ? 1 - persp : 1 + persp / 3;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad), ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      const [jx, jy] = jit[i] as Pt;
      return [cx + rx + jx, cy + ry + jy];
    });
    h = homography(corners, dst);
    const k = ([[keep[0], keep[1]], [keep[2], keep[1]], [keep[2], keep[3]], [keep[0], keep[3]]] as Pt[]).map((p) => apply(h, p));
    kb = [Math.min(...k.map((p) => p[0])), Math.min(...k.map((p) => p[1])), Math.max(...k.map((p) => p[0])), Math.max(...k.map((p) => p[1]))];
    if (kb[0] >= pad && kb[1] >= pad && kb[2] <= Wc - pad && kb[3] <= Hc - pad) break;
    scale *= 0.97;
  }
  const inv = homography(
    corners.map((p) => apply(h, p)),
    corners,
  );
  const out = Buffer.alloc(Wc * Hc * 3);
  const [br, bgc, bb] = rng.pick(BACKGROUNDS);
  const shadow = rng.float(0.1, 0.38);
  const angle = rng.float(0, Math.PI * 2);
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const proj = [[0, 0], [Wc, 0], [Wc, Hc], [0, Hc]].map(([x, y]) => (x as number) * ux + (y as number) * uy);
  const pmin = Math.min(...proj), pspan = Math.max(...proj) - pmin;
  const bright = rng.float(0.9, 1.0);
  const tint = [1.0 * bright, 0.985 * bright, 0.955 * bright];
  let seed = rng.int(1, 2 ** 31 - 2);
  const [h0, h1, h2, h3, h4, h5, h6, h7] = inv as [number, number, number, number, number, number, number, number];
  for (let y = 0; y < Hc; y++) {
    for (let x = 0; x < Wc; x++) {
      const g = ((x * ux + y * uy) - pmin) / pspan;
      const dxv = x / Wc - 0.5, dyv = y / Hc - 0.5;
      const light = (1 - shadow * g * g * (3 - 2 * g)) * (1 - 0.35 * (dxv * dxv + dyv * dyv));
      const w = h6 * x + h7 * y + 1;
      const sx = (h0 * x + h1 * y + h2) / w, sy = (h3 * x + h4 * y + h5) / w;
      const o = (y * Wc + x) * 3;
      if (sx >= 0 && sy >= 0 && sx < W - 1 && sy < H - 1) {
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy;
        const i00 = (iy * W + ix) * ch, i10 = i00 + ch, i01 = i00 + W * ch, i11 = i01 + ch;
        for (let c = 0; c < 3; c++) {
          const v = (src[i00 + c] as number) * (1 - fx) * (1 - fy) + (src[i10 + c] as number) * fx * (1 - fy)
            + (src[i01 + c] as number) * (1 - fx) * fy + (src[i11 + c] as number) * fx * fy;
          out[o + c] = Math.max(0, Math.min(255, v * (tint[c] as number) * light));
        }
      } else {
        seed = (seed * 48271) % 2147483647;
        const n = (seed / 2147483647 - 0.5) * 22;
        out[o] = Math.max(0, Math.min(255, (br + n) * light));
        out[o + 1] = Math.max(0, Math.min(255, (bgc + n) * light));
        out[o + 2] = Math.max(0, Math.min(255, (bb + n) * light));
      }
    }
  }
  // Crop: cut some edges at random, never into the filled boxes.
  const m = 8;
  const cut = (room: number) => (rng.chance(0.6) ? Math.floor(rng.float(0, Math.max(0, room))) : 0);
  const left = cut(kb[0] - m), top = cut(kb[1] - m);
  const right = cut(Wc - kb[2] - m), bottom = cut(Hc - kb[3] - m);
  const cw = Wc - left - right, chh = Hc - top - bottom;
  const blur = Math.round(rng.float(0.35, 1.0) * 100) / 100;
  const quality = rng.int(60, 85);
  const jpeg = await sharp(out, { raw: { width: Wc, height: Hc, channels: 3 } })
    .blur(blur)
    .extract({ left, top, width: cw, height: chh })
    .jpeg({ quality, chromaSubsampling: "4:2:0" })
    .toBuffer();
  const filledBox: [number, number, number, number] = [Math.floor(kb[0] - left), Math.floor(kb[1] - top), Math.ceil(kb[2] - left), Math.ceil(kb[3] - top)];
  return {
    jpeg,
    params: { page, tiltDeg: Math.round(tilt * 100) / 100, perspective: Math.round(persp * 1000) / 1000, shadow: Math.round(shadow * 100) / 100, blur, quality, width: cw, height: chh, filledBox },
  };
}
