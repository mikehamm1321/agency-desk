// The order CrossLink asks for each form's entries, as data. Each order records where it came from: the research
// (docs/research/crosslink.md sections 5 and 6) for W-2, SSA-1099 and 1095-A; the printed box order for every other
// form until the office screen capture (K8) gives CrossLink's real order. An order is plain JSON-shaped data, so a
// captured order can replace a built-in one without code changes: pass it to buildSheet or fillPayload as `order`
// (checkOrder says whether it covers every box of the form).
import { FORM_SPECS, type FormSpec } from "@agency/core";
import type { AddressPart } from "./format.ts";
import type { EntryMode, FormKey, Note } from "./types.ts";

export const PRINTED_ORDER_SOURCE = "printed-box-order, pending office capture";

interface StepBase {
  /** What to look for on the CrossLink screen. */
  crosslinkLabel: string;
  /** "crosslink" when the research gives CrossLink's own wording; "form" when it is the printed label. */
  labelFrom: "crosslink" | "form";
  note?: Note;
}

/** One box of the form (or one line of a name and address box). */
export interface BoxStep extends StepBase {
  specKey: string;
  part?: AddressPart;
  mode: EntryMode;
}

/** A value CrossLink asks for that is not printed on the form (an X on a questionnaire). */
export interface FixedStep extends StepBase {
  fixed: string;
}

export interface GroupField extends StepBase {
  key: string;
  mode: EntryMode;
}

/** The rows of a repeating group (state lines, box 12 codes, months), each row's fields in this order. */
export interface GroupStep {
  groupKey: string;
  /** Row heading; "{n}" is the row number from 1, "{<key>}" a value of that row ("Month {month}"). */
  rowLabel: string;
  /** Only rows whose `key` is (or is not) one of these values. */
  rows?: { key: string; in?: string[]; notIn?: string[] };
  /** Fields shown in the row heading instead of as rows of their own. */
  labelKeys?: string[];
  fields: GroupField[];
  note?: Note;
}

export type Step = BoxStep | FixedStep | GroupStep;

export interface EntryOrder {
  formType: FormKey;
  /** The CrossLink form to add, when the research names it. */
  crosslinkForm: string | null;
  /** Where this order comes from: a research citation, or PRINTED_ORDER_SOURCE. */
  source: string;
  /** True while the order is the printed box order and CrossLink's real order is not known. */
  pending: boolean;
  note?: Note;
  steps: Step[];
}

/** One entry of a document, in order, after the group rows are expanded. */
export interface Entry {
  /** Field path ("box1", "states.0.box16"), or "fixed.<n>". */
  path: string;
  specKey?: string;
  part?: AddressPart;
  groupKey?: string;
  row?: number;
  key?: string;
  fixed?: string;
  crosslinkLabel: string;
  labelFrom: "crosslink" | "form";
  box: string;
  mode: EntryMode;
  note?: Note;
}

const N = (en: string, es: string): Note => ({ en, es });

const NOTES = {
  pending: N(
    "CrossLink's order for this form is not known yet: this is the printed box order. Match each field by its label on the screen.",
    "Todavía no sabemos el orden de CrossLink para este formulario: este es el orden de las casillas impresas. Busque cada campo por su nombre en la pantalla.",
  ),
  notInSources: N(
    "Not in the CrossLink guides: find this field by its label.",
    "No está en las guías de CrossLink: busque este campo por su nombre.",
  ),
  w2Calculated: N(
    "CrossLink calculates this. Compare with the checked value and change it only if they differ. If the form shows zero, mark the X box.",
    "CrossLink lo calcula. Compárelo con el valor revisado y cámbielo solo si no coincide. Si el formulario muestra cero, marque la casilla X.",
  ),
  clientData: N(
    "Comes from Client Data in CrossLink: compare only.",
    "Viene de los datos del cliente en CrossLink: solo compare.",
  ),
  zip: N(
    "CrossLink fills the city and state from the ZIP.",
    "CrossLink llena la ciudad y el estado con el código postal.",
  ),
  cityFromZip: N(
    "Filled by CrossLink from the ZIP: compare only.",
    "CrossLink lo llena con el código postal: solo compare.",
  ),
  w2States: N(
    "One line per state, all in the same W-2.",
    "Una línea por estado, todas en el mismo W-2.",
  ),
  ssaOccurrence: N(
    "Must be the taxpayer's own name and SSN. On a joint return choose the taxpayer or spouse occurrence.",
    "Debe ser el nombre y el SSN de la persona. En una declaración conjunta elija contribuyente o cónyuge.",
  ),
  ssaMedicare: N(
    "Medicare premiums from the box 3 description: enter in the bottom left corner of the form and link to Schedule A.",
    "Primas de Medicare de la descripción de la casilla 3: anótelas en la esquina inferior izquierda y vincúlelas al Anexo A.",
  ),
  acaOpen: N(
    "On the ACA Questionnaire (form ACA Prem TC), opened from the verify error.",
    "En el cuestionario ACA (formulario ACA Prem TC), que se abre desde el error de verificación.",
  ),
  acaMonths: N(
    "Monthly amounts: enter only if CrossLink asks for them.",
    "Montos mensuales: anótelos solo si CrossLink los pide.",
  ),
  acaPart1: N(
    "Where CrossLink asks for this is not in the guides: compare with the form. A shared policy goes in Part 4.",
    "Las guías no dicen dónde lo pide CrossLink: compárelo con el formulario. Una póliza compartida va en la Parte 4.",
  ),
  linkCF: N(
    "Link to Schedule C or F from this box (Link to). From a search result, not yet confirmed.",
    "Vincule al Anexo C o F desde esta casilla (Link to). Dato de una búsqueda, sin confirmar.",
  ),
  linkCEF: N(
    "Link to Schedule C, E or F from this box (Link to). From a search result, not yet confirmed.",
    "Vincule al Anexo C, E o F desde esta casilla (Link to). Dato de una búsqueda, sin confirmar.",
  ),
  idClientData: N(
    "Not a CrossLink form: compare the name and address with Client Data.",
    "No es un formulario de CrossLink: compare el nombre y la dirección con los datos del cliente.",
  ),
};

function specOf(type: FormKey): FormSpec {
  return FORM_SPECS[type];
}

function box(type: FormKey, specKey: string, mode: EntryMode = "type", extra: Partial<BoxStep> = {}): BoxStep {
  const b = specOf(type).boxes.find((x) => x.key === specKey);
  if (!b) throw new Error(`no box ${specKey} on ${type}`);
  return { specKey, crosslinkLabel: b.label, labelFrom: "form", mode, ...extra };
}

function group(type: FormKey, groupKey: string, rowLabel: string, mode: EntryMode = "type", extra: Partial<GroupStep> = {}): GroupStep {
  const g = specOf(type).groups.find((x) => x.key === groupKey);
  if (!g) throw new Error(`no group ${groupKey} on ${type}`);
  return { groupKey, rowLabel, fields: g.boxes.map((b) => ({ key: b.key, crosslinkLabel: b.label, labelFrom: "form", mode })), ...extra };
}

function groupRowLabel(label: string, key: string): string {
  return key === "states" ? "State line {n}" : `${label} {n}`;
}

/** The printed box order of a form: every box in FORM_SPECS order, then each group's rows. */
export function printedOrder(type: FormKey, notes: Record<string, Note> = {}, crosslinkForm: string | null = null): EntryOrder {
  const spec = specOf(type);
  return {
    formType: type,
    crosslinkForm,
    source: PRINTED_ORDER_SOURCE,
    pending: true,
    note: NOTES.pending,
    steps: [
      ...spec.boxes.map((b) => box(type, b.key, "type", notes[b.key] ? { note: notes[b.key] } : {})),
      ...spec.groups.map((g) => group(type, g.key, groupRowLabel(g.label, g.key))),
    ],
  };
}

const W2: EntryOrder = {
  formType: "W-2",
  crosslinkForm: "FRM W-2",
  source: "crosslink-tutorials-2025 p.6-8; crosslink-wiki W-2 (summary)",
  pending: false,
  steps: [
    box("W-2", "employerEin", "type", { crosslinkLabel: "b. Employer's Identification Number", labelFrom: "crosslink" }),
    box("W-2", "employerName", "type", { part: "name", crosslinkLabel: "Employer's Name", labelFrom: "crosslink" }),
    box("W-2", "employerName", "type", { part: "name2", crosslinkLabel: "Employer's Name (second line)", labelFrom: "crosslink" }),
    box("W-2", "employerName", "type", { part: "street", crosslinkLabel: "Address", labelFrom: "crosslink" }),
    box("W-2", "employerName", "type", { part: "zip", crosslinkLabel: "Zip", labelFrom: "crosslink", note: NOTES.zip }),
    box("W-2", "employerName", "check", { part: "cityState", crosslinkLabel: "City, State", labelFrom: "form", note: NOTES.cityFromZip }),
    box("W-2", "box1", "type", { crosslinkLabel: "Wages", labelFrom: "crosslink" }),
    box("W-2", "box2", "type", { crosslinkLabel: "Box 2 Fed Tax Withheld", labelFrom: "crosslink" }),
    box("W-2", "box7"),
    group("W-2", "box12", "Box 12 ({n})"),
    box("W-2", "box3", "check", { crosslinkLabel: "SS Wages", labelFrom: "crosslink", note: NOTES.w2Calculated }),
    box("W-2", "box4", "check", { crosslinkLabel: "SS Tax", labelFrom: "crosslink", note: NOTES.w2Calculated }),
    box("W-2", "box5", "check", { crosslinkLabel: "Medicare Wages", labelFrom: "crosslink", note: NOTES.w2Calculated }),
    box("W-2", "box6", "check", { crosslinkLabel: "Medicare Tax", labelFrom: "crosslink", note: NOTES.w2Calculated }),
    group("W-2", "states", "State line {n}", "type", { note: NOTES.w2States }),
    // Not in the CrossLink guides: printed box order after the steps the guides name.
    box("W-2", "box8", "type", { note: NOTES.notInSources }),
    box("W-2", "box10", "type", { note: NOTES.notInSources }),
    box("W-2", "box11", "type", { note: NOTES.notInSources }),
    box("W-2", "box13Statutory", "type", { note: NOTES.notInSources }),
    box("W-2", "box13Retirement", "type", { note: NOTES.notInSources }),
    box("W-2", "box13SickPay", "type", { note: NOTES.notInSources }),
    group("W-2", "box14a", "Box 14a ({n})", "type", { note: NOTES.notInSources }),
    group("W-2", "box14b", "Box 14b ({n})", "type", { note: NOTES.notInSources }),
    box("W-2", "controlNumber", "type", { note: NOTES.notInSources }),
    // The taxpayer's part of the W-2 comes from Client Data.
    box("W-2", "employeeTin", "check", { note: NOTES.clientData }),
    box("W-2", "employeeName", "check", { note: NOTES.clientData }),
    box("W-2", "employeeAddress", "check", { note: NOTES.clientData }),
  ],
};

const SSA: EntryOrder = {
  formType: "SSA-1099",
  crosslinkForm: "FRM SSA-1099",
  source: "crosslink-wiki SSA-1099",
  pending: false,
  note: NOTES.ssaOccurrence,
  steps: [
    box("SSA-1099", "box3"),
    box("SSA-1099", "box4"),
    box("SSA-1099", "box5"),
    box("SSA-1099", "box6"),
    box("SSA-1099", "recipientAddress"),
    box("SSA-1099", "claimNumber"),
    box("SSA-1099", "medicarePartB", "type", { note: NOTES.ssaMedicare }),
    box("SSA-1099", "medicarePartD", "type", { note: NOTES.ssaMedicare }),
    box("SSA-1099", "recipientName", "check", { note: NOTES.ssaOccurrence }),
    box("SSA-1099", "recipientTin", "check", { note: NOTES.ssaOccurrence }),
  ],
};

const ACA_TOTALS: GroupField[] = [
  { key: "premium", crosslinkLabel: "A (Monthly enrollment premiums, total)", labelFrom: "crosslink", mode: "type" },
  { key: "slcsp", crosslinkLabel: "B (SLCSP premium, total)", labelFrom: "crosslink", mode: "type" },
  { key: "advancePtc", crosslinkLabel: "C (Advance payment of premium tax credit, total)", labelFrom: "crosslink", mode: "type" },
];

const F1095A: EntryOrder = {
  formType: "1095-A",
  crosslinkForm: "ACA Prem TC",
  source: "crosslink-tutorials-2025 p.56; crosslink-wiki shared policy (snippet)",
  pending: false,
  note: NOTES.acaOpen,
  steps: [
    { fixed: "X", crosslinkLabel: "Part 1, question A", labelFrom: "crosslink" },
    { fixed: "X", crosslinkLabel: "Part 2, Form 1095-A, question 2", labelFrom: "crosslink" },
    { groupKey: "months", rowLabel: "Annual totals (line 33)", rows: { key: "month", in: ["13"] }, labelKeys: ["month"], fields: ACA_TOTALS },
    {
      groupKey: "months", rowLabel: "Month {month}", rows: { key: "month", notIn: ["13"] }, labelKeys: ["month"], note: NOTES.acaMonths,
      fields: [
        { key: "premium", crosslinkLabel: "A premium", labelFrom: "form", mode: "check" },
        { key: "slcsp", crosslinkLabel: "B SLCSP premium", labelFrom: "form", mode: "check" },
        { key: "advancePtc", crosslinkLabel: "C advance payment of PTC", labelFrom: "form", mode: "check" },
      ],
    },
    ...FORM_SPECS["1095-A"].boxes.map((b) => box("1095-A", b.key, "check", { note: NOTES.acaPart1 })),
    group("1095-A", "coveredIndividuals", "Covered individual {n}", "check", { note: NOTES.acaPart1 }),
  ],
};

const ID: EntryOrder = {
  ...printedOrder("ID"),
  note: NOTES.idClientData,
  steps: FORM_SPECS.ID.boxes.map((b) => box("ID", b.key, "check", { note: NOTES.idClientData })),
};

/** The built-in order for every form the reader knows. */
export const ENTRY_ORDERS: Record<FormKey, EntryOrder> = {
  "W-2": W2,
  "1099-NEC": printedOrder("1099-NEC", { box1a: NOTES.linkCF }),
  "1099-INT": printedOrder("1099-INT"),
  "1099-DIV": printedOrder("1099-DIV"),
  "1099-MISC": printedOrder("1099-MISC"),
  "1099-R": printedOrder("1099-R", {}, "FRM 1099-R"),
  "1099-G": printedOrder("1099-G"),
  "1099-K": printedOrder("1099-K", { box1a: NOTES.linkCEF }),
  "SSA-1099": SSA,
  "1098": printedOrder("1098"),
  "1098-T": printedOrder("1098-T"),
  "1098-E": printedOrder("1098-E"),
  "1095-A": F1095A,
  ID,
};

export function isGroupStep(s: Step): s is GroupStep {
  return "groupKey" in s;
}
export function isFixedStep(s: Step): s is FixedStep {
  return "fixed" in s;
}

/**
 * What is wrong with an order (empty when it is usable): unknown boxes or groups, a box or group field the order
 * never shows (its value would be lost from the sheet), or the same box (and line) twice.
 */
export function checkOrder(order: EntryOrder): string[] {
  const problems: string[] = [];
  const spec = FORM_SPECS[order.formType];
  if (!spec) return [`unknown form type ${String(order.formType)}`];
  if (typeof order.source !== "string" || order.source.trim() === "") problems.push("no source recorded");
  if (!Array.isArray(order.steps)) return [...problems, "no steps"];
  const seen = new Set<string>();
  const covered = new Set<string>();
  for (const s of order.steps) {
    if (isFixedStep(s)) {
      if (typeof s.fixed !== "string") problems.push("fixed step without a value");
      continue;
    }
    if (isGroupStep(s)) {
      const g = spec.groups.find((x) => x.key === s.groupKey);
      if (!g) { problems.push(`unknown group ${s.groupKey}`); continue; }
      if (s.rows && !g.boxes.some((b) => b.key === s.rows?.key)) problems.push(`unknown row filter ${s.groupKey}.${s.rows.key}`);
      for (const k of [...s.fields.map((f) => f.key), ...(s.labelKeys ?? [])]) {
        if (!g.boxes.some((b) => b.key === k)) problems.push(`unknown field ${s.groupKey}.${k}`);
        covered.add(`${s.groupKey}.${k}`);
      }
      continue;
    }
    const b = spec.boxes.find((x) => x.key === s.specKey);
    if (!b) { problems.push(`unknown box ${s.specKey}`); continue; }
    if (s.mode !== "type" && s.mode !== "check") problems.push(`bad mode on ${s.specKey}`);
    const id = `${s.specKey}#${s.part ?? ""}`;
    if (seen.has(id)) problems.push(`duplicate ${id}`);
    seen.add(id);
    covered.add(s.specKey);
  }
  for (const b of spec.boxes) if (!covered.has(b.key)) problems.push(`missing box ${b.key}`);
  for (const g of spec.groups) for (const b of g.boxes) if (!covered.has(`${g.key}.${b.key}`)) problems.push(`missing field ${g.key}.${b.key}`);
  // Two steps over one group must not both show a row: only filtered steps may share a group.
  const groupSteps = order.steps.filter(isGroupStep);
  for (const s of groupSteps) {
    if (!s.rows && groupSteps.filter((t) => t.groupKey === s.groupKey).length > 1) problems.push(`group ${s.groupKey} shown twice`);
  }
  return problems;
}

/** The order to use for a form: the caller's replacement (checked) or the built-in one. */
export function entryOrderFor(type: FormKey, replacement?: EntryOrder): EntryOrder {
  if (!replacement) return ENTRY_ORDERS[type];
  if (replacement.formType !== type) throw new Error(`order is for ${replacement.formType}, document is ${type}`);
  const problems = checkOrder(replacement);
  if (problems.length) throw new Error(`entry order for ${type} is not usable: ${problems.join("; ")}`);
  return replacement;
}

function rowMatches(row: Record<string, unknown>, filter: GroupStep["rows"]): boolean {
  if (!filter) return true;
  const v = String(row[filter.key] ?? "").trim();
  if (filter.in && !filter.in.includes(v)) return false;
  if (filter.notIn && filter.notIn.includes(v)) return false;
  return true;
}

function headingFor(template: string, n: number, row: Record<string, unknown>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k === "n" ? String(n) : String(row[k] ?? "").trim()));
}

/** Expands an order over one document's group rows: the entries in the order CrossLink asks for them. */
export function expandOrder(order: EntryOrder, groups: Record<string, ReadonlyArray<Record<string, unknown>>>): Entry[] {
  const spec = FORM_SPECS[order.formType];
  const out: Entry[] = [];
  let fixed = 0;
  for (const s of order.steps) {
    if (isFixedStep(s)) {
      out.push({ path: `fixed.${fixed++}`, fixed: s.fixed, crosslinkLabel: s.crosslinkLabel, labelFrom: s.labelFrom, box: "", mode: "type", ...(s.note ? { note: s.note } : {}) });
      continue;
    }
    if (isGroupStep(s)) {
      const g = spec.groups.find((x) => x.key === s.groupKey);
      const rows = groups[s.groupKey] ?? [];
      rows.forEach((row, i) => {
        if (!rowMatches(row, s.rows)) return;
        const heading = headingFor(s.rowLabel, i + 1, row);
        for (const f of s.fields) {
          const b = g?.boxes.find((x) => x.key === f.key);
          const note = f.note ?? s.note;
          out.push({
            path: `${s.groupKey}.${i}.${f.key}`, groupKey: s.groupKey, row: i, key: f.key,
            crosslinkLabel: heading ? `${heading}: ${f.crosslinkLabel}` : f.crosslinkLabel,
            labelFrom: f.labelFrom, box: b?.box ?? "", mode: f.mode, ...(note ? { note } : {}),
          });
        }
      });
      continue;
    }
    const b = spec.boxes.find((x) => x.key === s.specKey);
    out.push({
      path: s.specKey, specKey: s.specKey, ...(s.part ? { part: s.part } : {}),
      crosslinkLabel: s.crosslinkLabel, labelFrom: s.labelFrom, box: b?.box ?? "", mode: s.mode, ...(s.note ? { note: s.note } : {}),
    });
  }
  return out;
}
