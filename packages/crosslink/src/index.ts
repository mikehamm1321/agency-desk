// @agency/crosslink: the CrossLink hand-off, rung 1 (AD-043). CrossLink has no API: the preparer types from a
// checked data sheet beside the photo. Pure functions, no I/O beyond producing bytes, shared by the app, the
// browser extension (AD-054) and the Windows helper (AD-055).
export type { EntryMode, FormKey, HandoffDocument, Note, Row, RowFlag, Sheet, SheetRow, Value } from "./types.ts";
export {
  ENTRY_ORDERS, PRINTED_ORDER_SOURCE, checkOrder, entryOrderFor, expandOrder, printedOrder,
  type BoxStep, type Entry, type EntryOrder, type FixedStep, type GroupField, type GroupStep, type Step,
} from "./entryOrder.ts";
export { digitsOf, formatMoney, maskTin, scrubTins, splitAddress, type AddressPart } from "./format.ts";
export { TIN_TEXT_KEYS, buildSheet, issuerOf, revealTin, type SheetOptions } from "./sheet.ts";
export { sheetPdf, type PdfOptions } from "./pdf.ts";
export { CSV_HEADER, csvCell, sheetCsv } from "./csv.ts";
export { MAX_NAME, archiveFileName, archiveFileNames, asciiFold, segment, type ArchiveNameParts } from "./naming.ts";
export { FILL_PAYLOAD_KIND, FILL_PAYLOAD_VERSION, fillPayload, type FillEntry, type FillForm, type FillOptions, type FillPayload } from "./fill.ts";
