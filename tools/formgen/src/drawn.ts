// Look-alikes for forms with no official fillable blank: SSA-1099 (an SSA form, not IRS) and a state ID.
// Both carry "SAMPLE" so nobody mistakes them for the real thing.
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { cents } from "./checks.ts";
import type { Rect } from "./irs/fill.ts";
import type { Rng } from "./rng.ts";
import { money, type Draft } from "./types.ts";

export interface DrawnPage {
  doc: PDFDocument;
  filled: Rect[];
  region: Rect;
  keep: Rect[];
}

const INK = rgb(0.08, 0.08, 0.1);
const RULE = rgb(0.25, 0.25, 0.3);
const LABEL = rgb(0.2, 0.2, 0.25);

function watermark(page: PDFPage, bold: PDFFont, size: number, x: number, y: number): void {
  page.drawText("SAMPLE", { x, y, size, font: bold, color: rgb(0.82, 0.82, 0.86), rotate: degrees(24), opacity: 0.55 });
}

function box(page: PDFPage, font: PDFFont, x: number, y: number, w: number, h: number, label: string): void {
  page.drawRectangle({ x, y, width: w, height: h, borderColor: RULE, borderWidth: 0.8 });
  page.drawText(label, { x: x + 3, y: y + h - 9, size: 6.5, font, color: LABEL });
}

function value(page: PDFPage, font: PDFFont, filled: Rect[], text: string, x: number, y: number, size = 9, right?: number, color = INK): void {
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const w = font.widthOfTextAtSize(line, size);
    const lx = right != null ? right - w : x;
    const ly = y - i * size * 1.2;
    page.drawText(line, { x: lx, y: ly, size, font, color });
    filled.push([lx, ly - 2, lx + w, ly + size]);
  });
}

export async function drawSsa1099(draft: Draft): Promise<DrawnPage> {
  const doc = await PDFDocument.create();
  doc.setTitle("SSA-1099 look-alike (SAMPLE)");
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const b = draft.read.boxes;
  const filled: Rect[] = [];
  const L = 40, R = 572, W = R - L;
  watermark(page, bold, 110, 140, 470);
  page.drawText("FORM SSA-1099 - SOCIAL SECURITY BENEFIT STATEMENT", { x: L, y: 752, size: 11, font: bold, color: INK });
  page.drawText("2026", { x: R - 52, y: 748, size: 22, font: bold, color: INK });
  page.drawText("SAMPLE - NOT AN OFFICIAL FORM. PART OF YOUR SOCIAL SECURITY BENEFITS SHOWN IN BOX 5 MAY BE TAXABLE INCOME.", { x: L, y: 738, size: 6.5, font, color: LABEL });
  page.drawText("SEE THE REVERSE FOR MORE INFORMATION.", { x: L, y: 730, size: 6.5, font, color: LABEL });
  // Row 1: boxes 1 and 2.
  box(page, font, L, 690, W * 0.62, 34, "Box 1. Name");
  box(page, font, L + W * 0.62, 690, W * 0.38, 34, "Box 2. Beneficiary's Social Security Number");
  value(page, font, filled, String(b.recipientName), L + 6, 697);
  value(page, font, filled, String(b.recipientTin), L + W * 0.62 + 6, 697);
  // Row 2: boxes 3, 4, 5.
  const third = W / 3;
  const amounts: Array<[string, string]> = [["Box 3. Benefits for 2026", "box3"], ["Box 4. Benefits Repaid to SSA in 2026", "box4"], ["Box 5. Net Benefits for 2026 (Box 3 minus Box 4)", "box5"]];
  amounts.forEach(([label, key], i) => {
    box(page, font, L + i * third, 652, third, 38, label);
    page.drawText("$", { x: L + i * third + 6, y: 659, size: 9, font, color: INK });
    value(page, font, filled, String(b[key]), 0, 659, 10, L + (i + 1) * third - 8);
  });
  // Description of amounts.
  box(page, font, L, 548, W * 0.5, 104, "DESCRIPTION OF AMOUNT IN BOX 3");
  box(page, font, L + W * 0.5, 548, W * 0.5, 104, "DESCRIPTION OF AMOUNT IN BOX 4");
  const partB = cents(b.medicarePartB);
  const partD = cents(b.medicarePartD);
  const box3 = cents(b.box3);
  const style = String(b.box3).includes(",") ? "comma" : "plain";
  const lines: Array<[string, string | null]> = [
    ["Paid by check or direct deposit", money(box3 - partB - partD, style)],
    ["Medicare Part B premiums deducted from your benefits", b.medicarePartB as string | null],
    ["Medicare Part D premiums deducted from your benefits", b.medicarePartD as string | null],
    ["Total Additions", money(partB + partD, style)],
    ["Benefits for 2026", String(b.box3)],
  ];
  let y = 628;
  for (const [label, amount] of lines) {
    if (amount == null) continue;
    page.drawText(label, { x: L + 6, y, size: 7.5, font, color: INK });
    value(page, font, filled, amount, 0, y, 8, L + W * 0.5 - 8);
    y -= 15;
  }
  const repaid = b.box4 === "NONE" || cents(b.box4) === 0 ? String(b.box4) : `Benefits repaid to SSA ${String(b.box4)}`;
  value(page, font, filled, repaid, L + W * 0.5 + 6, 628, 8);
  // Row 3: boxes 6, 7, 8.
  box(page, font, L, 508, W * 0.5, 40, "Box 6. Voluntary Federal Income Tax Withheld");
  page.drawText("$", { x: L + 6, y: 516, size: 9, font, color: INK });
  value(page, font, filled, String(b.box6), 0, 516, 10, L + W * 0.5 - 8);
  box(page, font, L + W * 0.5, 470, W * 0.5, 78, "Box 7. Address");
  value(page, font, filled, String(b.recipientAddress), L + W * 0.5 + 6, 526, 9);
  box(page, font, L, 470, W * 0.5, 38, "Box 8. Claim Number (Use this number if you need to contact SSA.)");
  value(page, font, filled, String(b.claimNumber), L + 6, 478, 10);
  page.drawText("Form SSA-1099-SM (1-2027)   SAMPLE   DO NOT RETURN THIS FORM TO SSA OR IRS", { x: L, y: 458, size: 6.5, font, color: LABEL });
  return { doc, filled, region: [24, 440, 590, 772], keep: [[R - 56, 744, R + 2, 770]] };
}

export async function drawId(draft: Draft, rng: Rng): Promise<DrawnPage> {
  const doc = await PDFDocument.create();
  doc.setTitle("ID look-alike (SAMPLE)");
  const page = doc.addPage([380, 250]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const b = draft.read.boxes;
  const filled: Rect[] = [];
  const tint = rng.pick([rgb(0.88, 0.93, 0.97), rgb(0.95, 0.92, 0.86), rgb(0.9, 0.95, 0.9)]);
  page.drawRectangle({ x: 10, y: 10, width: 360, height: 230, color: tint, borderColor: RULE, borderWidth: 1 });
  page.drawRectangle({ x: 10, y: 205, width: 360, height: 35, color: rgb(0.2, 0.3, 0.45) });
  value(page, bold, filled, String(b.state), 20, 217, 13, undefined, rgb(1, 1, 1));
  page.drawText("SAMPLE IDENTIFICATION CARD", { x: 50, y: 217, size: 13, font: bold, color: rgb(1, 1, 1) });
  page.drawText("NOT A REAL ID", { x: 290, y: 219, size: 7, font: bold, color: rgb(1, 1, 1) });
  // Photo placeholder.
  page.drawRectangle({ x: 22, y: 50, width: 92, height: 120, color: rgb(0.72, 0.74, 0.78) });
  page.drawCircle({ x: 68, y: 128, size: 22, color: rgb(0.55, 0.57, 0.62) });
  page.drawRectangle({ x: 38, y: 50, width: 60, height: 48, color: rgb(0.55, 0.57, 0.62) });
  watermark(page, bold, 64, 110, 60);
  page.drawText(`ID SAMPLE-${rng.digits(7)}`, { x: 128, y: 184, size: 10, font: bold, color: rgb(0.6, 0.1, 0.1) });
  page.drawText(`EXP 0${rng.int(1, 9)}/${rng.int(10, 28)}/20${rng.int(29, 33)}`, { x: 270, y: 184, size: 8, font, color: INK });
  page.drawText("NAME", { x: 128, y: 166, size: 6, font, color: LABEL });
  const name = String(b.fullName);
  const nameSize = font.widthOfTextAtSize(name, 10) > 225 ? 8 : 10;
  value(page, bold, filled, name, 128, 154, nameSize);
  page.drawText("ADDRESS", { x: 128, y: 136, size: 6, font, color: LABEL });
  value(page, font, filled, String(b.address), 128, 124, 9);
  page.drawText("SAMPLE  SAMPLE  SAMPLE", { x: 128, y: 30, size: 8, font, color: LABEL });
  return { doc, filled, region: [0, 0, 380, 250], keep: [] };
}
