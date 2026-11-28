// Server only. The CrossLink data sheet of one checked document (@agency/crosslink): PDF, CSV and the Document
// Archive file name. Tax ID numbers are masked: the sheet is never built with reveal.
import type { Language } from "@agency/core/contracts";
import { archiveFileName, buildSheet, sheetCsv, sheetPdf, type HandoffDocument, type Sheet } from "@agency/crosslink";
import { withoutBlankRows } from "./fields.ts";
import { splitName } from "./names.ts";
import type { HandoffSource } from "./types.ts";

export function handoffDocument(src: HandoffSource): HandoffDocument {
  const v = withoutBlankRows(src.values);
  return {
    formType: v.formType, taxYear: v.taxYear, corrected: v.corrected, boxes: v.boxes, groups: v.groups,
    flags: src.flags, issuer: src.issuer, checkedBy: src.checkedByName, checkedAt: src.checkedAt,
  };
}

export function sheetOf(src: HandoffSource): Sheet {
  return buildSheet(handoffDocument(src), { reveal: false });
}

/** The archive name of the document; the sheet files are named after it. */
export function archiveNameOf(src: HandoffSource): string {
  return archiveFileName({ ...splitName(src.client.label), formType: src.formType, issuer: src.issuer, taxYear: src.values.taxYear });
}

export async function sheetFile(src: HandoffSource, format: "pdf" | "csv", language: Language): Promise<{ bytes: Uint8Array; mimeType: string; fileName: string }> {
  const sheet = sheetOf(src);
  const base = archiveNameOf(src).replace(/\.pdf$/, "");
  if (format === "csv") {
    return { bytes: new TextEncoder().encode(sheetCsv(sheet)), mimeType: "text/csv; charset=utf-8", fileName: `${base}_sheet.csv` };
  }
  const bytes = await sheetPdf(sheet, { language, office: src.office.name, client: src.client.label });
  return { bytes, mimeType: "application/pdf", fileName: `${base}_sheet.pdf` };
}
