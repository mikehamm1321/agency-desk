import { describe, expect, it } from "vitest";
import { buildSheet, csvCell, sheetCsv, type Sheet } from "../src/index.ts";
import { containsTin, fullTins, sample, samples } from "./helpers.ts";

/** A small RFC 4180 reader, to prove the output parses back to the same cells. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\r" && text[i + 1] === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i++; }
    else cell += c;
  }
  return rows;
}

describe("sheetCsv", () => {
  it("one row per entry (form, box, label, value) with a header, CRLF line ends", () => {
    const sheet = buildSheet(sample("w2-004"));
    const csv = sheetCsv(sheet);
    expect(csv.endsWith("\r\n")).toBe(true);
    const rows = parseCsv(csv);
    expect(rows[0]).toEqual(["form", "box", "label", "value"]);
    expect(rows).toHaveLength(sheet.rows.length + 1);
    expect(rows[1]).toEqual(["W-2", "b", "b. Employer's Identification Number", "**-***5634"]);
    expect(rows.find((r) => r[2] === "Wages")).toEqual(["W-2", "1", "Wages", "92,812.70"]);
    expect(rows.find((r) => r[2] === "Employee's address and ZIP code")?.[3]).toBe("2620 Pellham Crest Ave\nMarina, CA 93933");
    expect(parseCsv(sheetCsv(sheet, { header: false }))).toHaveLength(sheet.rows.length);
  });

  it("quotes commas, quotes and line breaks (RFC 4180)", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("92,812.70")).toBe('"92,812.70"');
    expect(csvCell('Say "hi"')).toBe('"Say ""hi"""');
    expect(csvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
  });

  it("neutralizes cells a spreadsheet would read as a formula", () => {
    expect(csvCell("=HYPERLINK(\"http://x\",\"y\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\",\"\"y\"\")\"");
    expect(csvCell("+1+2")).toBe("'+1+2");
    expect(csvCell("-35.00")).toBe("'-35.00");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\t=1")).toBe("'\t=1");
    expect(csvCell("\r=1")).toBe("\"'\r=1\"");
    expect(csvCell("  =1")).toBe("'  =1");
    expect(csvCell("＝1")).toBe("'＝1");
    expect(csvCell("1-2")).toBe("1-2");
    expect(csvCell("W-2")).toBe("W-2");
  });

  it("a value from a form that looks like a formula comes out inert", () => {
    const doc = sample("1099nec-001");
    doc.boxes.accountNumber = "=cmd|' /C calc'!A0";
    doc.boxes.recipientName = "@Raúl, \"Ibáñez\"";
    const rows = parseCsv(sheetCsv(buildSheet(doc)));
    expect(rows.find((r) => r[2] === "Account number")?.[3]).toBe("'=cmd|' /C calc'!A0");
    expect(rows.find((r) => r[2] === "Recipient name")?.[3]).toBe("'@Raúl, \"Ibáñez\"");
    for (const r of rows) for (const c of r) expect(c).not.toMatch(/^[=+\-@\t\r]/);
  });

  it("several sheets in one file, and no full tax ID in any sample unless revealed", () => {
    const all = samples();
    const sheets: Sheet[] = all.map((s) => buildSheet(s.doc));
    const csv = sheetCsv(sheets);
    expect(parseCsv(csv)).toHaveLength(sheets.reduce((n, s) => n + s.rows.length, 0) + 1);
    for (const { id, doc } of all) {
      expect(containsTin(sheetCsv(buildSheet(doc)), fullTins(doc)), id).toBeNull();
    }
    const doc = sample("ssa1099-002");
    expect(containsTin(sheetCsv(buildSheet(doc, { reveal: true })), fullTins(doc))).not.toBeNull();
  });
});
