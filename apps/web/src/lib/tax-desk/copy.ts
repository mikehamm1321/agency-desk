// Staff copy for the Tax documents desk, English first, then Spanish. Plain and short, no em dashes. Box labels come
// from FORM_SPECS and stay in English: they are the words printed on the forms.
import type { ChecklistItem, DocumentStatus, Language, StaffRole, UploadSource } from "@agency/core/contracts";
import type { z } from "zod";
import type { FieldKind } from "./fields.ts";
import type { Reason } from "./types.ts";

type Status = z.infer<typeof DocumentStatus>;
type Source = z.infer<typeof UploadSource>;

/** Plain-words reasons for a failed code check (check names from @agency/extract). */
const CHECKS: Record<Language, Record<string, string>> = {
  en: {
    w2_ss_tax: "Social security tax is not 6.2% of wages",
    w2_wage_base: "Social security wages are over the wage base for the year",
    w2_wage_base_unknown_year: "No wage base is known for this tax year",
    w2_medicare_tax: "Medicare tax is not 1.45% of Medicare wages",
    w2_box1_vs_box5: "Box 1 wages do not fit the Medicare wages in box 5",
    div_1b_over_1a: "Qualified dividends are more than total dividends",
    r_2a_over_1: "Taxable amount is more than the gross distribution",
    ssa_net_benefits: "Net benefits are not benefits paid minus benefits repaid",
    k_months_sum: "The months do not add up to box 1a",
    k_1b_over_1a: "Card not present is more than the gross amount",
    a1095_annual_totals: "The months do not add up to the annual total",
    int_withholding_over_income: "Withholding is more than the interest",
    ssn_format: "Not a social security number",
    ein_format: "Not an employer ID number",
    tin_format: "Not a tax ID number",
    state_code: "Not a state code",
    tax_year_missing: "Tax year missing",
  },
  es: {
    w2_ss_tax: "El impuesto del Seguro Social no es el 6.2% de los salarios",
    w2_wage_base: "Los salarios del Seguro Social pasan el límite del año",
    w2_wage_base_unknown_year: "No se conoce el límite de salarios de este año fiscal",
    w2_medicare_tax: "El impuesto de Medicare no es el 1.45% de los salarios de Medicare",
    w2_box1_vs_box5: "Los salarios de la casilla 1 no cuadran con los de Medicare en la casilla 5",
    div_1b_over_1a: "Los dividendos calificados son más que el total de dividendos",
    r_2a_over_1: "La cantidad gravable es más que la distribución bruta",
    ssa_net_benefits: "Los beneficios netos no son los pagados menos los devueltos",
    k_months_sum: "Los meses no suman la casilla 1a",
    k_1b_over_1a: "Las tarjetas no presentes son más que el total",
    a1095_annual_totals: "Los meses no suman el total anual",
    int_withholding_over_income: "La retención es más que los intereses",
    ssn_format: "No es un número de Seguro Social",
    ein_format: "No es un número de identificación del empleador",
    tin_format: "No es un número de identificación fiscal",
    state_code: "No es un código de estado",
    tax_year_missing: "Falta el año fiscal",
  },
};

const NOT_PARSED: Record<Language, Partial<Record<FieldKind, string>> & { other: string }> = {
  en: { money: "Not an amount", date: "Not a date", count: "Not a number", year: "Not a year", percent: "Not a percentage", other: "Could not understand this value" },
  es: { money: "No es una cantidad", date: "No es una fecha", count: "No es un número", year: "No es un año", percent: "No es un porcentaje", other: "No se entiende este valor" },
};

const MONTHS: Record<Language, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
};

/** The office's time zone: server and browser show the same date and time. */
export const OFFICE_TZ = "America/Los_Angeles";

function parts(iso: string): { month: number; day: number; hour: string; minute: string; ymd: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const f = new Intl.DateTimeFormat("en-US", { timeZone: OFFICE_TZ, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { month: Number(p.month), day: Number(p.day), hour: p.hour ?? "00", minute: p.minute ?? "00", ymd: `${p.year}-${p.month}-${p.day}` };
}

export function shortDate(lang: Language, iso: string): string {
  const p = parts(iso);
  if (!p) return "";
  const m = MONTHS[lang][p.month - 1] ?? "";
  return lang === "en" ? `${m} ${p.day}` : `${p.day} ${m}`;
}

export function shortTime(iso: string): string {
  const p = parts(iso);
  return p ? `${p.hour}:${p.minute}` : "";
}

/** The office's calendar day of an instant, for "came in today". */
export function officeDay(iso: string): string {
  return parts(iso)?.ymd ?? "";
}

const en = {
  title: "Tax documents",
  sample: "Sample documents only. The role below is a stand-in until staff sign-in exists.",
  signedInAs: "Role",
  switchRole: "Switch",
  otherLanguage: "Español",
  roles: { owner: "Owner", preparer: "Preparer", agent: "Agent", front_desk: "Front desk" } satisfies Record<StaffRole, string>,
  todayH: "Waiting for a check",
  todaySub: "Documents that came in, newest first.",
  cameInToday: "Came in today",
  earlier: "Earlier",
  colReceived: "Received",
  colClient: "Client",
  colForm: "Form",
  colFrom: "From",
  colStatus: "Status",
  colFlags: "To check",
  colSource: "Sent by",
  open: "Open",
  noneWaiting: "Nothing here. Documents show up as clients and the front desk send them.",
  filterStatus: "Show",
  filterForm: "Form",
  filterSource: "Sent by",
  filterWaiting: "Waiting for a check",
  filterChecked: "Checked, not in CrossLink yet",
  filterAll: "All",
  anyForm: "Any form",
  anySource: "Anyone",
  apply: "Apply",
  status: {
    uploaded: "Uploaded", reading: "Being read", needs_check: "Waiting for a check", checked: "Checked",
    handed_off: "In CrossLink", manual: "Enter by hand", rejected: "Not a tax document",
  } satisfies Record<Status, string>,
  source: {
    client_link: "Client's upload link", new_client_form: "New client form", front_desk: "Front desk", staff_upload: "Staff upload",
  } satisfies Record<Source, string>,
  flags: (n: number) => (n === 0 ? "Nothing flagged" : n === 1 ? "1 field" : `${n} fields`),
  unknownForm: "Form not known",
  missingH: "Still missing",
  missingSub: "Clients with documents still to come, compared with last season.",
  colMissing: "Still to come",
  colLink: "Upload link",
  lastSeason: "last season",
  linkUnused: (date: string) => `Sent ${date}, not opened yet`,
  linkUsed: (n: number) => (n === 1 ? "Opened once" : `Opened ${n} times`),
  linkNone: "No link sent",
  noneMissing: "Every client has sent what they sent last season.",
  back: "Back to the list",
  photoH: "The document",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit",
  rotateLeft: "Rotate left",
  rotateRight: "Rotate right",
  openPdf: "Open the PDF",
  photoExpired: "The photo address expired. Getting a new one.",
  photoAlt: "Photo of the document",
  readH: "What the reader found",
  readSub: "Check every flagged field against the document: confirm it or correct it.",
  manualH: "Enter this document by hand",
  manualSub: "The reader could not read this one. Type the values from the document.",
  pickForm: "Which form is it?",
  useForm: "Use this form",
  flaggedH: "Check these first",
  allH: "Every field",
  formSection: "Form",
  boxesSection: "Boxes",
  rowN: (n: number) => `Row ${n}`,
  addRow: "Add a row",
  openLeft: (n: number) => (n === 0 ? "Every flagged field is resolved." : n === 1 ? "1 flagged field left." : `${n} flagged fields left.`),
  reason: {
    reads_disagree: "The two reads differ",
    unreadable: "Could not read",
    check_failed: "A check failed",
  },
  confirm: "Matches the document",
  save: "Save correction",
  undo: "Undo",
  confirmed: "Confirmed",
  corrected: "Corrected",
  show: "Show",
  hide: "Hide",
  revealNote: "Showing a tax ID is logged.",
  blank: "blank",
  checkboxOn: "Checked on the form",
  checkedTick: "Checked against the document",
  tickNeedsFlags: "Resolve every flagged field first.",
  tickNeedsSave: "Save or undo your changes first.",
  checkedBy: (name: string, date: string) => `Checked by ${name} on ${date}.`,
  handoffH: "Into CrossLink",
  handoffSub: "Type the values from the data sheet into CrossLink, with the document beside you.",
  sheetPdf: "Data sheet (PDF)",
  sheetCsv: "Data sheet (CSV)",
  sheetNote: "Tax IDs on the sheet show only the last four digits.",
  archiveName: "Document Archive file name",
  copy: "Copy",
  copied: "Copied",
  markEntered: "Mark as entered in CrossLink",
  deleteNote: "After this step the document and its numbers are deleted from Agency Desk. The checklist keeps a note that it is in CrossLink.",
  doneH: "Entered in CrossLink",
  doneSub: "The document and its numbers were deleted.",
  checklistH: "Checklist",
  checklist: (s: ChecklistItem["status"], date: string) => ({
    expected: "Expected", requested: "Requested", received: "Received", checked: "Checked",
    handed_off: `In CrossLink, ${date}`, not_needed: "Not needed",
  })[s],
  statusOnlyH: "Status",
  statusOnly: "Only a preparer or the owner can open the values and the photo.",
  receivedAt: (date: string, time: string) => `${date}, ${time}`,
  goneH: "This document is no longer here",
  goneSub: "It was entered in CrossLink and deleted, or it expired.",
  saving: "Saving",
  errors: {
    not_allowed: "Your role cannot do this.",
    not_found: "This document is no longer here.",
    bad_path: "That field is not on this form.",
    bad_value: "That value cannot be saved here.",
    nothing_to_confirm: "There is nothing to confirm on that field.",
    unresolved_flags: "Resolve every flagged field first.",
    wrong_status: "This document is not ready for that step.",
    form_type_needed: "Choose the form first.",
    bad_request: "That request was not understood.",
    not_configured: "Sign-in is not set up yet.",
    server_error: "Something went wrong. Try again.",
  } as Record<string, string>,
};

export type Copy = typeof en;

const es: Copy = {
  title: "Documentos de impuestos",
  sample: "Solo documentos de muestra. El rol de abajo es provisional hasta que exista el inicio de sesión del personal.",
  signedInAs: "Rol",
  switchRole: "Cambiar",
  otherLanguage: "English",
  roles: { owner: "Dueño", preparer: "Preparador", agent: "Agente", front_desk: "Recepción" },
  todayH: "Esperando revisión",
  todaySub: "Documentos recibidos, los más nuevos primero.",
  cameInToday: "Llegaron hoy",
  earlier: "Antes",
  colReceived: "Recibido",
  colClient: "Cliente",
  colForm: "Formulario",
  colFrom: "De",
  colStatus: "Estado",
  colFlags: "Por revisar",
  colSource: "Enviado por",
  open: "Abrir",
  noneWaiting: "No hay nada. Los documentos aparecen cuando los clientes y la recepción los envían.",
  filterStatus: "Mostrar",
  filterForm: "Formulario",
  filterSource: "Enviado por",
  filterWaiting: "Esperando revisión",
  filterChecked: "Revisados, todavía no en CrossLink",
  filterAll: "Todos",
  anyForm: "Cualquier formulario",
  anySource: "Cualquiera",
  apply: "Aplicar",
  status: {
    uploaded: "Subido", reading: "Leyéndose", needs_check: "Esperando revisión", checked: "Revisado",
    handed_off: "En CrossLink", manual: "Capturar a mano", rejected: "No es un documento de impuestos",
  },
  source: {
    client_link: "Enlace del cliente", new_client_form: "Formulario de cliente nuevo", front_desk: "Recepción", staff_upload: "Subido por el personal",
  },
  flags: (n: number) => (n === 0 ? "Nada marcado" : n === 1 ? "1 campo" : `${n} campos`),
  unknownForm: "Formulario desconocido",
  missingH: "Todavía faltan",
  missingSub: "Clientes con documentos por llegar, comparado con la temporada pasada.",
  colMissing: "Por llegar",
  colLink: "Enlace para subir",
  lastSeason: "temporada pasada",
  linkUnused: (date: string) => `Enviado el ${date}, todavía no abierto`,
  linkUsed: (n: number) => (n === 1 ? "Abierto una vez" : `Abierto ${n} veces`),
  linkNone: "No se envió enlace",
  noneMissing: "Todos los clientes enviaron lo de la temporada pasada.",
  back: "Volver a la lista",
  photoH: "El documento",
  zoomIn: "Acercar",
  zoomOut: "Alejar",
  fit: "Ajustar",
  rotateLeft: "Girar a la izquierda",
  rotateRight: "Girar a la derecha",
  openPdf: "Abrir el PDF",
  photoExpired: "La dirección de la foto venció. Pidiendo una nueva.",
  photoAlt: "Foto del documento",
  readH: "Lo que encontró el lector",
  readSub: "Compare cada campo marcado con el documento: confírmelo o corríjalo.",
  manualH: "Capture este documento a mano",
  manualSub: "El lector no pudo leer este. Escriba los valores del documento.",
  pickForm: "¿Qué formulario es?",
  useForm: "Usar este formulario",
  flaggedH: "Revise estos primero",
  allH: "Todos los campos",
  formSection: "Formulario",
  boxesSection: "Casillas",
  rowN: (n: number) => `Fila ${n}`,
  addRow: "Agregar una fila",
  openLeft: (n: number) => (n === 0 ? "Todos los campos marcados están resueltos." : n === 1 ? "Falta 1 campo marcado." : `Faltan ${n} campos marcados.`),
  reason: {
    reads_disagree: "Las dos lecturas no coinciden",
    unreadable: "No se pudo leer",
    check_failed: "Falló una revisión",
  },
  confirm: "Coincide con el documento",
  save: "Guardar corrección",
  undo: "Deshacer",
  confirmed: "Confirmado",
  corrected: "Corregido",
  show: "Mostrar",
  hide: "Ocultar",
  revealNote: "Mostrar un número de identificación fiscal queda registrado.",
  blank: "en blanco",
  checkboxOn: "Marcada en el formulario",
  checkedTick: "Revisado con el documento",
  tickNeedsFlags: "Primero resuelva todos los campos marcados.",
  tickNeedsSave: "Primero guarde o deshaga sus cambios.",
  checkedBy: (name: string, date: string) => `Revisado por ${name} el ${date}.`,
  handoffH: "A CrossLink",
  handoffSub: "Escriba los valores de la hoja de datos en CrossLink, con el documento a la vista.",
  sheetPdf: "Hoja de datos (PDF)",
  sheetCsv: "Hoja de datos (CSV)",
  sheetNote: "Los números de identificación fiscal en la hoja muestran solo los últimos cuatro dígitos.",
  archiveName: "Nombre del archivo para el Document Archive",
  copy: "Copiar",
  copied: "Copiado",
  markEntered: "Marcar como capturado en CrossLink",
  deleteNote: "Después de este paso el documento y sus números se borran de Agency Desk. La lista de documentos guarda una nota de que está en CrossLink.",
  doneH: "Capturado en CrossLink",
  doneSub: "El documento y sus números se borraron.",
  checklistH: "Lista de documentos",
  checklist: (s: ChecklistItem["status"], date: string) => ({
    expected: "Esperado", requested: "Pedido", received: "Recibido", checked: "Revisado",
    handed_off: `En CrossLink, ${date}`, not_needed: "No hace falta",
  })[s],
  statusOnlyH: "Estado",
  statusOnly: "Solo un preparador o el dueño pueden abrir los valores y la foto.",
  receivedAt: (date: string, time: string) => `${date}, ${time}`,
  goneH: "Este documento ya no está aquí",
  goneSub: "Se capturó en CrossLink y se borró, o venció.",
  saving: "Guardando",
  errors: {
    not_allowed: "Su rol no puede hacer esto.",
    not_found: "Este documento ya no está aquí.",
    bad_path: "Ese campo no está en este formulario.",
    bad_value: "Ese valor no se puede guardar aquí.",
    nothing_to_confirm: "No hay nada que confirmar en ese campo.",
    unresolved_flags: "Primero resuelva todos los campos marcados.",
    wrong_status: "Este documento no está listo para ese paso.",
    form_type_needed: "Primero elija el formulario.",
    bad_request: "No se entendió la solicitud.",
    not_configured: "El inicio de sesión todavía no está configurado.",
    server_error: "Algo salió mal. Intente de nuevo.",
  },
};

export const COPY: Record<Language, Copy> = { en, es };

/** Shown on every desk page where sign-in is not set up (both languages: no cookie is read there). */
export const NOT_CONFIGURED = {
  en: { h: "Sign-in is not set up yet", p: "The tax documents desk opens once staff sign-in is ready." },
  es: { h: "El inicio de sesión todavía no está configurado", p: "La sección de documentos de impuestos se abre cuando el inicio de sesión del personal esté listo." },
} as const;

/** A reason in plain words: the failed check by name, "Not an amount" for text that is not a value of its kind. */
export function reasonText(lang: Language, r: Reason, kind: FieldKind): string {
  if (r.flag === "not_parsed") return NOT_PARSED[lang][kind] ?? NOT_PARSED[lang].other;
  if (r.flag === "check_failed") return (r.check && CHECKS[lang][r.check]) || COPY[lang].reason.check_failed;
  return COPY[lang].reason[r.flag];
}

/** Every check name the copy explains (tests compare it with @agency/extract's CheckName list). */
export const EXPLAINED_CHECKS = Object.keys(CHECKS.en);
export const ALL_COPY_FOR_TESTS = { CHECKS, NOT_PARSED, MONTHS, NOT_CONFIGURED };
