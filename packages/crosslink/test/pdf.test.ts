import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { FORM_TYPES_READ } from "@agency/core";
import { buildSheet, sheetPdf, type PdfOptions } from "../src/index.ts";
import { containsTin, fullTins, sample, samples } from "./helpers.ts";

const OPTS: PdfOptions = { language: "en", office: "Sample Office", client: "Test Client" };

/** The text a reader of the PDF would get (poppler's pdftotext), plus the raw bytes as Latin-1. */
function pdfText(bytes: Uint8Array): string {
  return execFileSync("pdftotext", ["-enc", "UTF-8", "-", "-"], { input: Buffer.from(bytes) }).toString("utf8");
}

function firstOfEachType() {
  const all = samples();
  return FORM_TYPES_READ.map((t) => all.find((s) => s.doc.formType === t) as (typeof all)[number]);
}

describe("sheetPdf", () => {
  for (const { id, doc } of samples()) {
    it(`${id}: title, issuer, footer and masked tax IDs in the PDF text`, async () => {
      const sheet = buildSheet(doc);
      const bytes = await sheetPdf(sheet, OPTS);
      const text = pdfText(bytes);
      const flat = text.replace(/\s+/g, " ");
      expect(flat).toContain(`Form ${doc.formType}:`);
      if (sheet.issuer) expect(flat).toContain(sheet.issuer.slice(0, 20));
      expect(flat).toContain("Checked by Ana Preparer on February 3, 2027");
      expect(flat).toContain("Tax ID numbers show only the last four digits.");
      const tins = fullTins(doc);
      expect(containsTin(text, tins), `${id}: full tax ID ending`).toBeNull();
      expect(containsTin(Buffer.from(bytes).toString("latin1"), tins)).toBeNull();
      for (const t of tins) expect(flat).toContain(t.replace(/\D/g, "").slice(5, 9));
      // Every non-blank value is in the text (multi-line values by their first line).
      for (const r of sheet.rows.filter((x) => x.value !== "")) expect(flat, `${id} ${r.path}`).toContain(r.value.split("\n")[0]?.slice(0, 18));
    });
  }

  it("each document starts on its own page; a short one is one page", async () => {
    const docs = firstOfEachType().filter((s) => s.doc.formType !== "1095-A");
    const bytes = await sheetPdf(docs.map((s) => buildSheet(s.doc)), OPTS);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(docs.length);
    const one = await PDFDocument.load(await sheetPdf(buildSheet(sample("1098e-001")), OPTS));
    expect(one.getPageCount()).toBe(1);
  });

  it("a long document continues on a next page with its header", async () => {
    const bytes = await sheetPdf(buildSheet(sample("1095a-001")), OPTS);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    const text = pdfText(bytes).replace(/\s+/g, " ");
    expect(text).toContain("(continued)");
    expect(text).toContain(`Page ${pdf.getPageCount()} of ${pdf.getPageCount()}`);
  });

  it("rows are in entry order: W-2 EIN before employer name before wages before box 2", async () => {
    const text = pdfText(await sheetPdf(buildSheet(sample("w2-004")), OPTS)).replace(/\s+/g, " ");
    const at = (s: string) => text.indexOf(s);
    expect(at("b. Employer's Identification Number")).toBeGreaterThan(0);
    // The employer's name is also in the header, so look for it after the EIN row.
    const nameRow = text.indexOf("Ashgrove Home Health Services Inc.", at("b. Employer's Identification Number"));
    expect(nameRow).toBeGreaterThan(0);
    expect(nameRow).toBeLessThan(at("4471 Quenby St"));
    expect(at("4471 Quenby St")).toBeLessThan(at("92,812.70"));
    expect(at("92,812.70")).toBeLessThan(at("12,993.78"));
    expect(text).toContain("SS Wages (compare only)");
    expect(text).toContain("Employer: Ashgrove Home Health Services Inc.");
    expect(text).toContain("Germán Martínez");
  });

  it("marks flagged rows and shows a corrected form", async () => {
    const doc = sample("1098t-002");
    doc.flags = { box1: ["reads_disagree"] };
    const text = pdfText(await sheetPdf(buildSheet(doc), OPTS));
    expect(text).toContain("CHECK");
    expect(text).toContain("CORRECTED");
    expect(pdfText(await sheetPdf(buildSheet(sample("1098e-001")), OPTS))).not.toContain("CHECK");
  });

  it("Spanish: the page copy is in Spanish", async () => {
    const text = pdfText(await sheetPdf(buildSheet(sample("1099nec-001")), { ...OPTS, language: "es" })).replace(/\s+/g, " ");
    expect(text).toContain("Revisado por Ana Preparer el 3 de febrero de 2027");
    expect(text).toContain("Año fiscal 2026");
    expect(text).toContain("pendiente de la captura en la oficina");
    expect(text).toContain("Los números de identificación fiscal muestran solo los últimos cuatro dígitos.");
  });

  it("blank boxes are named in one line under the rows; a flagged blank box stays a row", async () => {
    const doc = sample("1098e-002");
    doc.boxes.box2 = false;
    doc.boxes.accountNumber = null;
    doc.flags = { accountNumber: ["unreadable"] };
    const text = pdfText(await sheetPdf(buildSheet(doc), OPTS)).replace(/\s+/g, " ");
    expect(text).toMatch(/Blank on the form: [^.]*2 If checked, box 1 does not include/);
    expect(text).toContain("Account number");
    expect(text).toMatch(/CHECK blank/);
    const es = pdfText(await sheetPdf(buildSheet(doc), { ...OPTS, language: "es" })).replace(/\s+/g, " ");
    expect(es).toContain("En blanco en el formulario:");
  });

  it("not checked yet says so", async () => {
    const doc = sample("1098-001");
    doc.checkedBy = null;
    expect(pdfText(await sheetPdf(buildSheet(doc), OPTS))).toContain("Not checked yet");
  });

  it("full tax IDs appear only when the sheet was revealed, with a warning", async () => {
    const doc = sample("1095a-002");
    const tins = fullTins(doc);
    const open = pdfText(await sheetPdf(buildSheet(doc, { reveal: true }), OPTS));
    expect(containsTin(open, tins)).not.toBeNull();
    expect(open.replace(/\s+/g, " ")).toContain("This sheet shows full tax ID numbers.");
    const shut = pdfText(await sheetPdf(buildSheet(doc), OPTS));
    expect(containsTin(shut, tins)).toBeNull();
  });

  it("metadata holds no client data", async () => {
    const pdf = await PDFDocument.load(await sheetPdf(buildSheet(sample("w2-004")), OPTS));
    expect(pdf.getTitle()).toBe("W-2 data sheet");
    expect(pdf.getAuthor()).toBeUndefined();
  });

  it("draws text outside the standard font without failing", async () => {
    const doc = sample("1098e-001");
    doc.boxes.recipientName = "Nguyễn Thị Ánh 王";
    const text = pdfText(await sheetPdf(buildSheet(doc), OPTS));
    expect(text).toContain("Nguyen Thi Ánh ?");
  });
});
