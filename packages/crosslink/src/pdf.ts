// The data sheet as a printable PDF (pdf-lib): each document starts on its own page, large readable text, the form
// title and issuer at the top, rows in entry order, flagged rows marked, and who checked it at the foot. The PDF
// holds only what the sheet holds, so tax ID numbers are masked unless the sheet was built with reveal: true.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Language } from "@agency/core";
import type { Sheet, SheetRow } from "./types.ts";

export interface PdfOptions {
  language: Language;
  /** Office name shown at the top. */
  office: string;
  /** Client name shown at the top. */
  client: string;
}

const COPY = {
  en: {
    form: "Form", issuer: "Issuer", taxYear: "Tax year", corrected: "CORRECTED", client: "Client", office: "Office",
    crosslinkForm: "CrossLink form", notKnown: "not known yet", order: "Entry order", pending: "pending office capture",
    box: "Box", field: "Field", value: "Value", check: "CHECK", compare: "compare only", blank: "blank", blanks: "Blank on the form",
    checkedBy: (name: string, date: string) => `Checked by ${name} on ${date}`, notChecked: "Not checked yet",
    masked: "Tax ID numbers show only the last four digits.",
    revealed: "This sheet shows full tax ID numbers. Do not store or email it; shred it after use.",
    page: (n: number, of: number) => `Page ${n} of ${of}`, continued: "continued",
    months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    date: (d: number, m: string, y: number) => `${m} ${d}, ${y}`,
  },
  es: {
    form: "Formulario", issuer: "Emisor", taxYear: "Año fiscal", corrected: "CORREGIDO", client: "Cliente", office: "Oficina",
    crosslinkForm: "Formulario en CrossLink", notKnown: "todavía no se sabe", order: "Orden de entrada", pending: "pendiente de la captura en la oficina",
    box: "Casilla", field: "Campo", value: "Valor", check: "REVISAR", compare: "solo comparar", blank: "en blanco", blanks: "En blanco en el formulario",
    checkedBy: (name: string, date: string) => `Revisado por ${name} el ${date}`, notChecked: "Sin revisar",
    masked: "Los números de identificación fiscal muestran solo los últimos cuatro dígitos.",
    revealed: "Esta hoja muestra números de identificación fiscal completos. No la guarde ni la envíe por correo; destrúyala después de usarla.",
    page: (n: number, of: number) => `Página ${n} de ${of}`, continued: "continuación",
    months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
    date: (d: number, m: string, y: number) => `${d} de ${m} de ${y}`,
  },
} as const;

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 40;
const COL_BOX = MARGIN;
const COL_LABEL = MARGIN + 52;
const COL_VALUE = 370;
const LABEL_W = COL_VALUE - COL_LABEL - 12;
const VALUE_W = PAGE_W - MARGIN - COL_VALUE;
const FOOTER_H = 58;
const SIZE = { title: 18, head: 12, small: 9, label: 11, value: 13, note: 9 };
const INK = rgb(0, 0, 0);
const GRAY = rgb(0.38, 0.38, 0.38);
const RED = rgb(0.72, 0, 0);
const FLAG_BG = rgb(1, 0.93, 0.6);
const RULE = rgb(0.8, 0.8, 0.8);

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

/** Text the standard fonts can draw (line breaks kept): characters outside WinAnsi lose their accent, or become "?". */
function drawable(font: PDFFont, text: string): string {
  const set = new Set(font.getCharacterSet());
  let out = "";
  for (const ch of text.normalize("NFC").replace(/[\t\r]/g, " ")) {
    const cp = ch.codePointAt(0) as number;
    if (set.has(cp) || ch === "\n") { out += ch; continue; }
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
    out += [...base].every((c) => set.has(c.codePointAt(0) as number)) && base !== "" ? base : "?";
  }
  return out;
}

/** Wraps text (which may hold "\n") to a width; long words are broken. */
function wrap(font: PDFFont, size: number, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of drawable(font, text).split("\n")) {
    let line = "";
    for (const word of para.split(/ +/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(tryLine, size) <= width) { line = tryLine; continue; }
      if (line) lines.push(line);
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

function lineHeight(size: number): number {
  return Math.round(size * 1.3);
}

interface Laid {
  row: SheetRow;
  label: string[];
  note: string[];
  value: string[];
  height: number;
}

function layRow(fonts: Fonts, row: SheetRow, language: Language, showNote: boolean): Laid {
  const t = COPY[language];
  const label = wrap(fonts.regular, SIZE.label, row.mode === "check" ? `${row.label} (${t.compare})` : row.label, LABEL_W);
  const note = row.note && showNote ? wrap(fonts.regular, SIZE.note, row.note[language], LABEL_W) : [];
  const value = row.value === "" ? [t.blank] : wrap(fonts.bold, SIZE.value, row.value, VALUE_W);
  const left = label.length * lineHeight(SIZE.label) + note.length * lineHeight(SIZE.note);
  const right = value.length * lineHeight(SIZE.value);
  const flagLine = row.flagged ? lineHeight(SIZE.small) : 0;
  return { row, label, note, value, height: Math.max(left, right + flagLine, lineHeight(SIZE.value) + flagLine) + 6 };
}

function formatDate(at: string, language: Language): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(at);
  if (!m) return at;
  const month = COPY[language].months[Number(m[2]) - 1];
  return month ? COPY[language].date(Number(m[3]), month, Number(m[1])) : at;
}

function text(page: PDFPage, font: PDFFont, s: string, x: number, y: number, size: number, color = INK) {
  page.drawText(drawable(font, s), { x, y, size, font, color });
}

/** Draws the header; returns the y below it. */
function header(page: PDFPage, fonts: Fonts, sheet: Sheet, opt: PdfOptions, continued: boolean): number {
  const t = COPY[opt.language];
  let y = PAGE_H - MARGIN - SIZE.title;
  const title = `${t.form} ${sheet.formType}: ${sheet.title}${continued ? ` (${t.continued})` : ""}`;
  for (const line of wrap(fonts.bold, SIZE.title, title, PAGE_W - 2 * MARGIN)) {
    text(page, fonts.bold, line, MARGIN, y, SIZE.title);
    y -= lineHeight(SIZE.title);
  }
  if (sheet.issuer) {
    text(page, fonts.bold, `${sheet.issuerRole ?? t.issuer}: ${sheet.issuer}`, MARGIN, y, SIZE.head + 2);
    y -= lineHeight(SIZE.head + 2);
  }
  const year = `${t.taxYear} ${sheet.taxYear ?? "?"}`;
  text(page, fonts.regular, year, MARGIN, y, SIZE.head);
  if (sheet.corrected) text(page, fonts.bold, t.corrected, MARGIN + fonts.regular.widthOfTextAtSize(year, SIZE.head) + 16, y, SIZE.head, RED);
  y -= lineHeight(SIZE.head);
  text(page, fonts.regular, `${t.client}: ${opt.client}   ${t.office}: ${opt.office}`, MARGIN, y, SIZE.head);
  y -= lineHeight(SIZE.head);
  if (!continued) {
    text(page, fonts.regular, `${t.crosslinkForm}: ${sheet.crosslinkForm ?? t.notKnown}`, MARGIN, y, SIZE.small, GRAY);
    y -= lineHeight(SIZE.small);
    const order = `${t.order}: ${sheet.orderSource}${sheet.orderPending ? ` (${t.pending})` : ""}`;
    for (const line of wrap(fonts.regular, SIZE.small, order, PAGE_W - 2 * MARGIN)) {
      text(page, fonts.regular, line, MARGIN, y, SIZE.small, GRAY);
      y -= lineHeight(SIZE.small);
    }
    if (sheet.orderNote) {
      for (const line of wrap(fonts.regular, SIZE.small, sheet.orderNote[opt.language], PAGE_W - 2 * MARGIN)) {
        text(page, fonts.regular, line, MARGIN, y, SIZE.small, GRAY);
        y -= lineHeight(SIZE.small);
      }
    }
  }
  y -= 6;
  text(page, fonts.bold, t.box, COL_BOX, y, SIZE.small);
  text(page, fonts.bold, t.field, COL_LABEL, y, SIZE.small);
  text(page, fonts.bold, t.value, COL_VALUE, y, SIZE.small);
  y -= 4;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 1, color: INK });
  return y - 4;
}

function footer(page: PDFPage, fonts: Fonts, sheet: Sheet, language: Language, n: number, of: number) {
  const t = COPY[language];
  let y = MARGIN + FOOTER_H - SIZE.head;
  page.drawLine({ start: { x: MARGIN, y: y + SIZE.head + 4 }, end: { x: PAGE_W - MARGIN, y: y + SIZE.head + 4 }, thickness: 1, color: INK });
  const checked = sheet.checked ? t.checkedBy(sheet.checked.by, formatDate(sheet.checked.at, language)) : t.notChecked;
  text(page, fonts.bold, checked, MARGIN, y, SIZE.head, sheet.checked ? INK : RED);
  const pageText = t.page(n, of);
  text(page, fonts.regular, pageText, PAGE_W - MARGIN - fonts.regular.widthOfTextAtSize(pageText, SIZE.small), y, SIZE.small, GRAY);
  y -= lineHeight(SIZE.head);
  for (const line of wrap(fonts.regular, SIZE.small, sheet.revealed ? t.revealed : t.masked, PAGE_W - 2 * MARGIN)) {
    text(page, sheet.revealed ? fonts.bold : fonts.regular, line, MARGIN, y, SIZE.small, sheet.revealed ? RED : GRAY);
    y -= lineHeight(SIZE.small);
  }
}

function drawRow(page: PDFPage, fonts: Fonts, laid: Laid, top: number, language: Language) {
  const { row } = laid;
  if (row.flagged) page.drawRectangle({ x: MARGIN - 4, y: top - laid.height + 2, width: PAGE_W - 2 * MARGIN + 8, height: laid.height - 2, color: FLAG_BG });
  let y = top - SIZE.label - 2;
  text(page, fonts.bold, row.box, COL_BOX, y, SIZE.label);
  for (const line of laid.label) {
    text(page, fonts.regular, line, COL_LABEL, y, SIZE.label);
    y -= lineHeight(SIZE.label);
  }
  for (const line of laid.note) {
    text(page, fonts.regular, line, COL_LABEL, y + 2, SIZE.note, GRAY);
    y -= lineHeight(SIZE.note);
  }
  let vy = top - SIZE.value - 1;
  if (row.flagged) {
    text(page, fonts.bold, COPY[language].check, COL_VALUE, top - SIZE.small - 1, SIZE.small, RED);
    vy -= lineHeight(SIZE.small);
  }
  for (const line of laid.value) {
    text(page, row.value === "" ? fonts.regular : fonts.bold, line, COL_VALUE, vy, row.value === "" ? SIZE.label : SIZE.value, row.value === "" ? GRAY : INK);
    vy -= lineHeight(SIZE.value);
  }
  page.drawLine({ start: { x: MARGIN, y: top - laid.height }, end: { x: PAGE_W - MARGIN, y: top - laid.height }, thickness: 0.5, color: RULE });
}

/** Rows the PDF lists: every row with a value, and every flagged row even when blank. */
function shown(row: SheetRow): boolean {
  return row.value !== "" || row.flagged;
}

/** The boxes left blank, named once in a line under the rows ("7 Social security tips; 8 Allocated tips"). */
function blankLine(sheet: Sheet): string[] {
  const names = sheet.rows
    .filter((r) => !shown(r) && !r.part && !r.path.startsWith("fixed."))
    .map((r) => (r.box && !r.label.startsWith(r.box) ? `${r.box} ${r.label}` : r.label));
  return [...new Set(names)];
}

/**
 * The sheet(s) as PDF bytes. Each document starts on a new page; a long one continues on the next page with the
 * header repeated. Rows with a value (and flagged rows) are listed in entry order; the blank boxes are named in one
 * line under them, so the preparer can see nothing was skipped. A note shows once for a run of rows that share it.
 */
export async function sheetPdf(sheets: Sheet | readonly Sheet[], options: PdfOptions): Promise<Uint8Array> {
  const list = Array.isArray(sheets) ? (sheets as readonly Sheet[]) : [sheets as Sheet];
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(list.length === 1 ? `${list[0]?.formType} data sheet` : "Data sheets");
  pdf.setCreator("Agency Desk");
  const fonts: Fonts = { regular: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };

  for (const sheet of list) {
    const rows = sheet.rows.filter(shown);
    const laid = rows.map((r, i) => layRow(fonts, r, options.language, !r.note || rows[i - 1]?.note?.en !== r.note.en));
    const blanks = blankLine(sheet);
    const blankText = blanks.length ? wrap(fonts.regular, SIZE.small, `${COPY[options.language].blanks}: ${blanks.join("; ")}`, PAGE_W - 2 * MARGIN) : [];
    const blankHeight = blankText.length * lineHeight(SIZE.small) + (blankText.length ? 8 : 0);
    const pages: Laid[][] = [];
    // Measure the header on a page that draws nothing, to know where pages break (the first page's header is taller).
    let current: Laid[] = [];
    let first = true;
    const room = (isFirst: boolean) => {
      const scratch = { drawText() {}, drawLine() {}, drawRectangle() {} } as unknown as PDFPage;
      return header(scratch, fonts, sheet, options, !isFirst) - (MARGIN + FOOTER_H) - 6;
    };
    let left = room(true);
    for (const l of laid) {
      if (l.height > left && current.length > 0) {
        pages.push(current);
        current = [];
        first = false;
        left = room(first);
      }
      current.push(l);
      left -= l.height;
    }
    pages.push(current);
    // The blank-box line goes under the last row, or on a page of its own when it does not fit.
    const blankOwnPage = blankHeight > left;
    if (blankOwnPage) pages.push([]);

    pages.forEach((pageRows, i) => {
      const page = pdf.addPage([PAGE_W, PAGE_H]);
      let y = header(page, fonts, sheet, options, i > 0);
      for (const l of pageRows) {
        drawRow(page, fonts, l, y, options.language);
        y -= l.height;
      }
      if (i === pages.length - 1) {
        y -= 6 + SIZE.small;
        for (const line of blankText) {
          text(page, fonts.regular, line, MARGIN, y, SIZE.small, GRAY);
          y -= lineHeight(SIZE.small);
        }
      }
      footer(page, fonts, sheet, options.language, i + 1, pages.length);
    });
  }
  return pdf.save();
}
